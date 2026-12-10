"""Write parsed matches to Postgres. Re-loading a match replaces it (idempotent)."""
from __future__ import annotations

from pathlib import Path

import psycopg

from .competitions import COMPETITIONS, season_label
from .parse import ParsedMatch

PLAYER_COLS = ["match_id", "player_id", "team_id", "kickoff", "competition_id", "started", "minutes",
               "minutes_source", "goals", "penalty_goals", "headed_goals", "free_kick_goals", "own_goals",
               "assists", "penalties_missed", "yellow_cards", "red_cards", "rating"]
TEAM_COLS = ["match_id", "team_id", "opponent_id", "is_home", "kickoff", "competition_id", "goals_for",
             "goals_against", "result", "shootout_won", "coach_id", "coach_source"]
EVENT_COLS = ["match_id", "seq", "minute", "added_minute", "type", "team_id", "player_id", "related_id"]
MATCH_COLS = ["id", "competition_id", "season", "round", "kickoff", "home_team_id", "away_team_id",
              "home_score", "away_score", "decided_by", "home_pens", "away_pens", "aggregate", "detail_level",
              "added_h1", "added_h2", "added_et1", "added_et2"]


MIGRATIONS = Path(__file__).resolve().parents[2] / "db" / "migrations"


def apply_migrations(conn: psycopg.Connection, folder: Path = MIGRATIONS) -> list[str]:
    """Apply db/migrations/*.sql not yet recorded, in file-name order, each in its own transaction.

    schema.sql only runs when the Docker volume is first created, so every later
    schema change goes in a numbered file here. Returns the names applied.
    """
    applied: list[str] = []
    with conn.transaction():  # each block commits on its own, so a migration's locks are released at once
        conn.execute("""CREATE TABLE IF NOT EXISTS schema_migrations (
                            name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())""")
        done = {r[0] for r in conn.execute("SELECT name FROM schema_migrations").fetchall()}
    for f in sorted(folder.glob("*.sql")):
        if f.name in done:
            continue
        with conn.transaction():
            conn.execute(f.read_text(encoding="utf-8"))
            conn.execute("INSERT INTO schema_migrations (name) VALUES (%s)", (f.name,))
        applied.append(f.name)
    return applied


def ensure_competitions(conn: psycopg.Connection) -> None:
    with conn.cursor() as cur:
        cur.executemany(
            """INSERT INTO competitions (id, name, kind, country, first_season) VALUES (%s,%s,%s,%s,%s)
               ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, kind=EXCLUDED.kind,
                 country=EXCLUDED.country, first_season=EXCLUDED.first_season""",
            [(c.id, c.name, c.kind, c.country, season_label(c.first_season)) for c in COMPETITIONS])


def _insert(cur, table: str, cols: list[str], rows: list[dict]) -> None:
    if not rows:
        return
    sql = f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join(['%s'] * len(cols))})"
    cur.executemany(sql, [tuple(r.get(c) for c in cols) for r in rows])


def save_match(conn: psycopg.Connection, pm: ParsedMatch) -> None:
    with conn.cursor() as cur:
        cur.executemany(
            """INSERT INTO teams (id, name, short_name) VALUES (%s,%s,%s)
               ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,
                 short_name=COALESCE(EXCLUDED.short_name, teams.short_name)""",
            [(t["id"], t["name"], t["short_name"]) for t in pm.teams.values()])
        cur.executemany(
            """INSERT INTO players (id, name) VALUES (%s,%s)
               ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name WHERE players.name LIKE 'player %%'""",
            list(pm.players.items()))
        cur.executemany("INSERT INTO coaches (id, name) VALUES (%s,%s) ON CONFLICT (id) DO NOTHING",
                        [(k, v or f"coach {k}") for k, v in pm.coaches.items()])
        cur.execute("DELETE FROM matches WHERE id = %s", (pm.match["id"],))
        _insert(cur, "matches", MATCH_COLS, [pm.match])
        _insert(cur, "team_matches", TEAM_COLS, pm.team_matches)
        _insert(cur, "player_matches", PLAYER_COLS, pm.player_matches)
        _insert(cur, "match_events", EVENT_COLS, pm.events)


# A team's coach for a match without one = the coach of its previous and next matches,
# when those two agree and are within 120 days (long enough to span a summer break, so a
# season-opening cup game gets one). If they differ (a sacking in between),
# it stays NULL rather than guessing.
INFER_COACHES = """
WITH gaps AS (
    SELECT t.match_id, t.team_id,
      (SELECT p.coach_id FROM team_matches p
        WHERE p.team_id = t.team_id AND p.coach_source = 'fotmob'
          AND p.kickoff < t.kickoff AND p.kickoff > t.kickoff - interval '120 days'
        ORDER BY p.kickoff DESC LIMIT 1) AS prev_coach,
      (SELECT n.coach_id FROM team_matches n
        WHERE n.team_id = t.team_id AND n.coach_source = 'fotmob'
          AND n.kickoff > t.kickoff AND n.kickoff < t.kickoff + interval '120 days'
        ORDER BY n.kickoff ASC LIMIT 1) AS next_coach
    FROM team_matches t
    WHERE t.coach_source IS DISTINCT FROM 'fotmob'
)
UPDATE team_matches t
   SET coach_id = g.prev_coach, coach_source = 'inferred'
  FROM gaps g
 WHERE t.match_id = g.match_id AND t.team_id = g.team_id
   AND g.prev_coach IS NOT NULL AND g.prev_coach = g.next_coach
"""


# Red and yellow cards per club per match, counting players only: a card shown to a
# manager or bench staff has no player row in that match (the parser drops those).
# Only fills rows still NULL, i.e. matches loaded or re-loaded since the last run.
CARD_COUNTS = """
UPDATE team_matches t
   SET red_cards = c.reds, yellow_cards = c.yellows
  FROM (
    SELECT tm.match_id, tm.team_id,
           count(e.seq) FILTER (WHERE e.type IN ('red', 'second_yellow')) AS reds,
           count(e.seq) FILTER (WHERE e.type = 'yellow') AS yellows
      FROM team_matches tm
      LEFT JOIN match_events e
        ON e.match_id = tm.match_id AND e.team_id = tm.team_id
       AND e.type IN ('red', 'second_yellow', 'yellow')
       AND EXISTS (SELECT 1 FROM player_matches x WHERE x.match_id = e.match_id AND x.player_id = e.player_id)
     WHERE tm.red_cards IS NULL
     GROUP BY tm.match_id, tm.team_id
  ) c
 WHERE t.match_id = c.match_id AND t.team_id = c.team_id
"""


def card_counts(conn: psycopg.Connection) -> int:
    with conn.cursor() as cur:
        cur.execute(CARD_COUNTS)
        return cur.rowcount


def derive(conn: psycopg.Connection) -> dict:
    """Everything computed from loaded matches. Run after any load."""
    return {"coaches_inferred": infer_coaches(conn), "card_counts": card_counts(conn)}


# ESPN has no coaches: an ESPN-loaded match gets the club's last FotMob coach.
# shortcut: wrong after a sacking from Dec 2026 on; needs a coach source or a manual override table.
CARRY_COACHES = """
UPDATE team_matches t
   SET coach_id = (SELECT p.coach_id FROM team_matches p
                    WHERE p.team_id = t.team_id AND p.coach_source = 'fotmob' AND p.kickoff < t.kickoff
                    ORDER BY p.kickoff DESC LIMIT 1),
       coach_source = 'inferred'
 WHERE t.match_id >= 10000000000 AND t.coach_id IS NULL
   AND EXISTS (SELECT 1 FROM team_matches p
                WHERE p.team_id = t.team_id AND p.coach_source = 'fotmob' AND p.kickoff < t.kickoff)
"""


def infer_coaches(conn: psycopg.Connection) -> int:
    with conn.cursor() as cur:
        cur.execute("UPDATE team_matches SET coach_id = NULL, coach_source = NULL WHERE coach_source = 'inferred'")
        cur.execute(INFER_COACHES)
        n = cur.rowcount
        cur.execute(CARRY_COACHES)
        return n + cur.rowcount
