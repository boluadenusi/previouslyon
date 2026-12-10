"""ESPN parser and id matching. No network: synthetic payloads, plus real summaries from the
local cache (data/cache/espn, not in git) when present. The id tests need the local Postgres."""
from __future__ import annotations

import datetime as dt
import gzip
import json
from pathlib import Path

import psycopg
import pytest

from previouslyon.espn import ID_BASE, MATCH_BASE, EspnIds, apply_ids, parse_espn, pick, team_pick
from previouslyon.load import apply_migrations, infer_coaches, save_match
from previouslyon.parse import SkipMatch
from tests.test_loader import scratch_db  # noqa: F401  (fixture)

ROOT = Path(__file__).resolve().parents[2]
HOME, AWAY = 368, 364


def ev(kind, clock, players, *, team=HOME, text="", shootout=False):
    return {"type": {"text": kind}, "clock": {"displayValue": clock}, "text": text, "shootout": shootout,
            "team": {"id": str(team)}, "participants": [{"athlete": {"id": str(p), "displayName": f"P{p}"}}
                                                          for p in players]}


def summary(*, events=(), commentary=(), status="STATUS_FULL_TIME", score=(0, 0), pens=(None, None),
            starters=(11, 11), names=None, when="2026-11-29T14:00Z") -> dict:
    """Home team 368 (players 1000..), away team 364 (players 2000..), 3 subs each."""
    names = names or {}

    def roster(team, base, n):
        return {"team": {"id": str(team)}, "roster": [
            {"starter": i < n, "athlete": {"id": str(base + i), "displayName": names.get(base + i, f"P{base + i}")}}
            for i in range(n + 3)]}

    def side(team, where, s, p):
        c = {"homeAway": where, "score": str(s), "team": {"id": str(team), "displayName": f"Team {team}",
                                                          "shortDisplayName": f"T{team}"}}
        if p is not None:
            c["shootoutScore"] = float(p)
        return c

    return {"header": {"id": "401879229", "competitions": [{
                "date": when, "status": {"type": {"name": status, "completed": True}},
                "competitors": [side(HOME, "home", score[0], pens[0]), side(AWAY, "away", score[1], pens[1])]}]},
            "rosters": [roster(HOME, 1000, starters[0]), roster(AWAY, 2000, starters[1])],
            "keyEvents": list(events), "commentary": list(commentary)}


def prow(pm, pid):
    return next(r for r in pm.player_matches if r["player_id"] == pid)


# ---- parser -------------------------------------------------------------------------

def test_goal_types_assists_and_full_detail():
    pm = parse_espn(summary(score=(3, 1), events=[
        ev("Goal - Header", "5'", [1001, 1002]),
        ev("Goal - Free-kick", "30'", [1003]),
        ev("Penalty - Scored", "45'+2'", [1001]),
        ev("Goal", "80'", [2005], team=AWAY, text="Goal! ... Assisted by P2006 with a cross."),
    ]), 47, "2026/2027")
    m = pm.match
    assert (m["id"], m["detail_level"], m["decided_by"]) == (MATCH_BASE + 401879229, "full", "regular")
    assert {k: prow(pm, 1001)[k] for k in ("goals", "headed_goals", "penalty_goals")} == \
           {"goals": 2, "headed_goals": 1, "penalty_goals": 1}
    assert prow(pm, 1003)["free_kick_goals"] == 1
    assert prow(pm, 1002)["assists"] == 1
    assert prow(pm, 2006)["assists"] == 1  # assist only named in the text
    pen = next(e for e in pm.events if e["type"] == "penalty_goal")
    assert (pen["minute"], pen["added_minute"]) == (45, 2)


def test_own_goal_belongs_to_the_players_club():
    pm = parse_espn(summary(score=(1, 0), events=[ev("Own Goal", "25'", [2003], team=HOME)]), 47, "x")
    og = pm.events[0]
    assert (og["type"], og["team_id"], og["player_id"]) == ("own_goal", AWAY, 2003)
    assert (prow(pm, 2003)["own_goals"], prow(pm, 2003)["goals"]) == (1, 0)


def test_cards_subs_and_derived_minutes():
    pm = parse_espn(summary(events=[
        ev("Yellow Card", "30'", [1004]),
        ev("Red Card", "60'", [1004], text="Second yellow card to P1004 (Team 368) for a bad foul."),
        ev("Red Card", "70'", [2001], team=AWAY, text="P2001 (Team 364) is shown the red card."),
        ev("Substitution", "59'", [1011, 1005]),
        ev("Penalty - Saved", "75'", [2002], team=AWAY),
    ]), 47, "x")
    assert [e["type"] for e in pm.events] == ["yellow", "second_yellow", "red", "sub", "missed_penalty"]
    assert (prow(pm, 1004)["yellow_cards"], prow(pm, 1004)["red_cards"], prow(pm, 1004)["minutes"]) == (1, 1, 60)
    assert prow(pm, 2001)["minutes"] == 70
    assert (prow(pm, 1011)["started"], prow(pm, 1011)["minutes"]) == (False, 31)
    assert prow(pm, 1005)["minutes"] == 59
    assert prow(pm, 1012)["minutes"] == 0  # unused sub
    assert prow(pm, 2002)["penalties_missed"] == 1


def test_shootout_and_board_added_time():
    pm = parse_espn(summary(status="STATUS_FINAL_PEN", score=(1, 1), pens=(4, 3), events=[
        ev("Goal", "10'", [1001]), ev("Goal", "100'", [2001], team=AWAY),
        ev("Penalty - Scored", "120'", [1002], shootout=True),
    ], commentary=[
        {"time": {"displayValue": "45'"}, "text": "Fourth official has announced 2 minutes of added time."},
        {"time": {"displayValue": "90'+1'"}, "text": "Fourth official has announced 5 minutes of added time."},
        {"time": {"displayValue": "120'"}, "text": "Fourth official has announced 1 minute of added time."},
    ]), 132, "x")
    m = pm.match
    assert (m["decided_by"], m["home_pens"], m["away_pens"], m["detail_level"]) == ("penalties", 4, 3, "full")
    assert (m["added_h1"], m["added_h2"], m["added_et1"], m["added_et2"]) == (2, 5, None, 1)
    assert sum(r["goals"] for r in pm.player_matches) == 2  # shootout kick is not a goal
    assert {r["team_id"]: r["shootout_won"] for r in pm.team_matches} == {HOME: True, AWAY: False}
    assert max(r["minutes"] for r in pm.player_matches) == 120


def test_missing_lineups_and_goals():
    pm = parse_espn(summary(score=(2, 0), starters=(0, 0), events=[ev("Goal", "5'", [1001])]), 47, "x")
    assert pm.match["detail_level"] == "score"
    with pytest.raises(SkipMatch):
        parse_espn(summary(status="STATUS_POSTPONED"), 47, "x")


def test_apply_ids_keeps_known_team_names():
    pm = parse_espn(summary(score=(1, 0), events=[ev("Goal", "5'", [1001, 1002])]), 47, "x")
    apply_ids(pm, {HOME: 50, AWAY: ID_BASE + AWAY}, {1001: 7, 1002: 8})
    assert list(pm.teams) == [ID_BASE + AWAY]  # team 50 came from FotMob: its stored name stays
    assert (pm.match["home_team_id"], pm.events[0]["player_id"], pm.events[0]["related_id"]) == (50, 7, 8)
    assert {r["team_id"] for r in pm.player_matches} == {50, ID_BASE + AWAY}


def test_pick_names():
    cands = [(1, "Vinícius Júnior"), (2, "Heung-Min Son"), (3, "Ben White"), (4, "Brandon White")]
    assert pick("Vinicius Junior", cands) == 1
    assert pick("Heung Min Son", cands) == 2
    assert pick("B. White", cands) is None  # two Whites
    assert pick("Benjamin White", cands) is None
    squad = [(1, "Min-Jae Kim"), (2, "Yeray Alvarez"), (3, "Gian-Luca Waldschmidt"), (4, "Gabriel"),
             (5, "Gabriel Jesus"), (6, "Ji-Soo Kim")]
    assert pick("Kim Min-Jae", squad) == 1  # Korean name order
    assert pick("Yeray", squad) == 2
    assert pick("Luca Waldschmidt", squad) == 3  # same surname, only one in the squad
    assert pick("Gabriel Magalhães", squad) == 4  # FotMob's "Gabriel"; Gabriel Jesus isn't inside the name
    assert pick("Kim", squad) is None  # fits two: not guessed
    assert pick("Yeray", squad, loose=False) is None  # across all clubs only exact names count


def test_team_names():
    cands = [(1, "Bodø/Glimt"), (2, "LASK"), (3, "SD Huesca"), (4, "Real Madrid"), (5, "Real Betis")]
    assert team_pick(["Bodo/Glimt", None], cands) == 1
    assert team_pick(["LASK Linz"], cands) == 2
    assert team_pick(["Huesca"], cands) == 3
    assert team_pick(["Real"], cands) is None


@pytest.mark.parametrize("path", sorted((ROOT / "data" / "cache" / "espn").glob("*.json.gz"))[:40] or [None])
def test_real_summaries_add_up(path):
    if path is None:
        pytest.skip("no ESPN summaries in the local cache")
    try:
        pm = parse_espn(json.load(gzip.open(path, "rt", encoding="utf-8")), 0, "x")
    except SkipMatch:
        pytest.skip("not a finished match")
    m = pm.match
    if m["detail_level"] == "full":
        assert sum(r["goals"] + r["own_goals"] for r in pm.player_matches) == m["home_score"] + m["away_score"]
        assert sum(r["started"] is True for r in pm.player_matches) == 22


# ---- id matching (local Postgres) -------------------------------------------------------

def scoreboard_event(score=(1, 0), when="2026-11-29T14:00Z", names=("Everton", "Liverpool")):
    return {"id": "401879229", "date": when, "competitions": [{"competitors": [
        {"homeAway": "home", "score": str(score[0]), "team": {"id": str(HOME), "displayName": names[0]}},
        {"homeAway": "away", "score": str(score[1]), "team": {"id": str(AWAY), "displayName": names[1]}}]}]}


@pytest.fixture
def db(scratch_db):  # noqa: F811
    with psycopg.connect(scratch_db) as conn:
        conn.execute((ROOT / "db" / "schema.sql").read_text(encoding="utf-8"))
        apply_migrations(conn)
        conn.execute("INSERT INTO competitions VALUES (47, 'Premier League', 'league', 'ENG', '2016/2017')")
        conn.execute("INSERT INTO teams VALUES (10, 'Everton', NULL), (20, 'Liverpool FC', 'Liverpool')")
        conn.execute("INSERT INTO players VALUES (1, 'Jordan Pickford'), (2, 'Dominik Szoboszlai'), (3, 'Mohamed Salah')")
        conn.execute("INSERT INTO coaches VALUES (77, 'Coach Everton')")
        conn.execute("""INSERT INTO matches (id, competition_id, season, kickoff, home_team_id, away_team_id,
                          home_score, away_score, detail_level)
                        VALUES (500, 47, '2026/2027', '2026-11-29 14:00+00', 10, 20, 1, 0, 'full')""")
        conn.execute("""INSERT INTO team_matches VALUES
            (500, 10, 20, true, '2026-11-29 14:00+00', 47, 1, 0, 'W', NULL, 77, 'fotmob'),
            (500, 20, 10, false, '2026-11-29 14:00+00', 47, 0, 1, 'L', NULL, NULL, NULL)""")
        conn.execute("""INSERT INTO player_matches (match_id, player_id, team_id, kickoff, competition_id) VALUES
            (500, 1, 10, '2026-11-29 14:00+00', 47), (500, 2, 20, '2026-11-29 14:00+00', 47),
            (500, 3, 20, '2026-11-29 14:00+00', 47)""")
        yield conn


def test_same_match_pins_teams_and_players(db):
    ids = EspnIds(db)
    # names nobody would match, so only the shared match can tell
    assert ids.teams(47, scoreboard_event(names=("Toffees", "Reds")), create=False) == (10, 20)
    pm = parse_espn(summary(score=(1, 0), names={1000: "Jordan Pickford", 2000: "Dominik Szoboszlai",
                                                 2001: "Mo Salah"}), 47, "2026/2027")
    got = ids.players(pm, {HOME: 10, AWAY: 20}, create=False, same_match=500)
    assert got == {1000: 1, 2000: 2, 2001: 3}  # "Mo Salah" = the only M. Salah in that squad
    assert 1005 not in got  # no one by that name in the FotMob copy: left unmapped, not guessed
    assert ids.existing_match(10, 20, dt.datetime(2026, 11, 29, 15, tzinfo=dt.timezone.utc)) == 500


def test_new_match_reuses_ids_and_carries_the_coach(db):
    ids = EspnIds(db)
    ev_ = scoreboard_event(score=(2, 2), when="2026-12-06T15:00Z")
    home, away = ids.teams(47, ev_, create=True)
    assert (home, away) == (10, 20)  # by name: "Everton", and "Liverpool" = Liverpool FC's short name
    pm = parse_espn(summary(score=(0, 0), when="2026-12-06T15:00Z",
                            names={1000: "Jordan Pickford", 2001: "Mohamed Salah"}), 47, "2026/2027")
    players = ids.players(pm, {HOME: home, AWAY: away}, create=True)
    assert players[1000] == 1 and players[2001] == 3
    assert players[1001] == ID_BASE + 1001  # never seen before: a new id, not a FotMob one
    apply_ids(pm, {HOME: home, AWAY: away}, players)
    save_match(db, pm)
    infer_coaches(db)
    coach = db.execute("SELECT coach_id, coach_source FROM team_matches WHERE match_id = %s AND team_id = 10",
                       (pm.match["id"],)).fetchone()
    assert coach == (77, "inferred")
    assert db.execute("SELECT name FROM teams WHERE id = 20").fetchone() == ("Liverpool FC",)


def test_shared_match_beats_a_club_name_guess(db):
    # FotMob: "Hamburger SV" in the Bundesliga, and an amateur "HEBC Hamburg" from a DFB Pokal tie
    db.execute("""INSERT INTO competitions VALUES (54, 'Bundesliga', 'league', 'GER', '2016/2017'),
                                                  (209, 'DFB Pokal', 'cup', 'GER', '2016/2017')""")
    db.execute("INSERT INTO teams VALUES (30, 'Hamburger SV', NULL), (40, 'HEBC Hamburg', NULL), (50, 'Werder Bremen', NULL)")
    db.execute("""INSERT INTO matches (id, competition_id, season, kickoff, home_team_id, away_team_id,
                      home_score, away_score, detail_level) VALUES
                  (600, 54, '2026/2027', '2026-11-22 16:30+00', 50, 30, 4, 0, 'full'),
                  (601, 209, '2026/2027', '2026-10-28 17:00+00', 40, 50, 0, 3, 'full')""")
    db.execute("""INSERT INTO team_matches (match_id, team_id, opponent_id, is_home, kickoff, competition_id,
                      goals_for, goals_against, result) VALUES
                  (600, 50, 30, true, '2026-11-22 16:30+00', 54, 4, 0, 'W'),
                  (600, 30, 50, false, '2026-11-22 16:30+00', 54, 0, 4, 'L'),
                  (601, 40, 50, true, '2026-10-28 17:00+00', 209, 0, 3, 'L'),
                  (601, 50, 40, false, '2026-10-28 17:00+00', 209, 3, 0, 'W')""")
    hsv, werder = {"id": "1", "displayName": "Hamburg SV"}, {"id": "2", "displayName": "Werder Bremen"}

    def event(home, away, score, when):
        e = scoreboard_event(score=score, when=when)
        e["competitions"][0]["competitors"][0]["team"] = home
        e["competitions"][0]["competitors"][1]["team"] = away
        return e

    # no FotMob copy, and no Bundesliga club called "Hamburg": unknown, not the amateur HEBC
    assert EspnIds(db).teams(54, event(hsv, werder, (1, 1), "2026-12-05T14:30Z"), create=False) == (None, 50)
    # the FotMob copy of Werder 4-0 HSV settles it
    assert EspnIds(db).teams(54, event(werder, hsv, (4, 0), "2026-11-22T16:30Z"), create=False) == (50, 30)
