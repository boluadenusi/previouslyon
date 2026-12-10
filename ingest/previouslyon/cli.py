"""Backfill and update.

  python -m previouslyon.cli backfill                       # everything, all seasons
  python -m previouslyon.cli backfill --comp 47 --season 2016/2017 --limit 20
  python -m previouslyon.cli update                         # last 7 days from ESPN (FotMob returns 401 since Dec 2026)
  python -m previouslyon.cli update --since 2026-11-01      # longer window, e.g. to catch up or to link ids
  python -m previouslyon.cli reload                         # rebuild DB from cache only, no network
  python -m previouslyon.cli derive                         # recompute coaches + card counts only
"""
from __future__ import annotations

import argparse
import datetime as dt
import gzip
import json
import os
import sys
import time
from collections import Counter

import psycopg

from .competitions import BY_ID, COMPETITIONS, season_label, seasons_for
from .espn import MATCH_BASE, Espn, EspnIds, apply_ids, kickoff_of, parse_espn
from .fetch import CACHE, Blocked, FotMob
from .load import apply_migrations, derive, ensure_competitions, save_match
from .parse import SkipMatch, parse_match


def current_start_year(today: dt.date | None = None) -> int:
    today = today or dt.date.today()
    return today.year if today.month >= 7 else today.year - 1


def db_url() -> str:
    url = os.environ.get("DATABASE_URL")
    if not url:
        env = os.path.join(os.path.dirname(__file__), "..", "..", ".env")
        if os.path.exists(env):
            for line in open(env, encoding="utf-8"):
                if line.startswith("DATABASE_URL="):
                    url = line.split("=", 1)[1].strip()
    return url or "postgresql://previouslyon:previouslyon_dev@localhost:5433/previouslyon"


def relevant(fixtures: list[dict], top_flight: set[str] | None) -> list[dict]:
    out = []
    for m in fixtures:
        st = m.get("status") or {}
        if not st.get("finished") or st.get("cancelled"):
            continue
        if top_flight is not None and str(m["home"]["id"]) not in top_flight and str(m["away"]["id"]) not in top_flight:
            continue  # cup game between two lower-league clubs
        out.append(m)
    return out


def migrate(conn: psycopg.Connection) -> None:
    for name in apply_migrations(conn):
        print(f"  applied migration {name}", flush=True)


RECONNECTS = 5  # database reconnect attempts before giving up
MAX_CONSECUTIVE_ERRORS = 20  # something systematic is wrong (blocked, offline, schema change): stop


class Abort(Exception):
    pass


def keep_awake() -> None:
    """Ask Windows not to idle-sleep while this process runs (released on exit). A closed lid still sleeps."""
    if sys.platform == "win32":
        import ctypes
        ES_CONTINUOUS, ES_SYSTEM_REQUIRED = 0x80000000, 0x00000001
        ctypes.windll.kernel32.SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED)


def load_matches(conn, fm: FotMob, args, comps, cur_year: int, stats: Counter) -> None:
    """Fetch, parse and save every relevant match. Raises Blocked / Abort to stop the run."""
    consecutive_errors = 0
    recent_cutoff = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=7)
    # a rerun (or a reconnect) skips matches already saved; `reload` re-saves everything after a parser change
    saved = {r[0] for r in conn.execute("SELECT id FROM matches").fetchall()}
    for comp in comps:
        seasons = seasons_for(comp, cur_year)
        if args.season:
            seasons = [s for s in seasons if s in args.season]
        if args.mode == "update":
            seasons = seasons[-1:]
        for season in seasons:
            is_current = season == seasons_for(comp, cur_year)[-1]
            league = fm.league(comp.id, season, current=is_current, refresh=args.mode == "update")
            got = (league.get("details") or {}).get("selectedSeason") or season
            if got != season:
                print(f"  ! {comp.name} {season}: FotMob returned {got}, skipping", flush=True)
                continue
            top = None
            if comp.league_for_teams:
                top_league = fm.league(comp.league_for_teams, season, current=is_current)
                top = {str(m[s]["id"]) for m in top_league["fixtures"]["allMatches"] for s in ("home", "away")}
            fixtures = relevant((league.get("fixtures") or {}).get("allMatches") or [], top)
            if args.limit:
                fixtures = fixtures[: args.limit]
            for m in fixtures:
                kick = dt.datetime.fromisoformat(m["status"]["utcTime"].replace("Z", "+00:00"))
                refresh = args.mode == "update" and kick > recent_cutoff
                if not refresh and int(m["id"]) in saved:
                    continue
                if args.mode == "update" and not refresh and fm.has_match(m["id"]):
                    continue
                try:
                    data = fm.match(m["id"], refresh=refresh)
                    pm = parse_match(data, comp.id, season, m)
                    with conn.transaction():  # savepoint: one bad match doesn't sink the season
                        save_match(conn, pm)
                except SkipMatch:
                    stats["skipped"] += 1
                    consecutive_errors = 0
                    continue
                except Blocked:
                    raise
                except Exception as e:  # keep going; report at the end
                    stats["errors"] += 1
                    consecutive_errors += 1
                    print(f"  x {m['id']}: {e!r}", file=sys.stderr, flush=True)
                    if consecutive_errors >= MAX_CONSECUTIVE_ERRORS:
                        raise Abort(f"{consecutive_errors} failures in a row, last: {e!r}")
                    continue
                consecutive_errors = 0
                stats["loaded"] += 1
                stats[pm.match["detail_level"]] += 1
                if pm.warnings and args.verbose:
                    print(f"  ~ {m['id']}: {'; '.join(pm.warnings)}", flush=True)
            conn.commit()
            print(f"{comp.name} {season}: {len(fixtures)} matches  (requests so far {fm.requests_made})", flush=True)


def run(args) -> None:
    keep_awake()
    fm = FotMob(delay=args.delay)
    comps = [BY_ID[c] for c in args.comp] if args.comp else COMPETITIONS
    stats = Counter()
    for attempt in range(1, RECONNECTS + 1):
        try:
            with psycopg.connect(db_url()) as conn:
                migrate(conn)
                ensure_competitions(conn)
                conn.commit()
                try:
                    load_matches(conn, fm, args, comps, current_start_year(), stats)
                except (Blocked, Abort) as e:
                    conn.commit()  # keep everything loaded so far; a rerun resumes from the cache
                    print(f"stopped: {e}. Loaded so far: {dict(stats)}", file=sys.stderr, flush=True)
                    sys.exit(2)
                d = derive(conn)
                conn.commit()
            break
        except psycopg.OperationalError as e:
            # usually the laptop slept and the connection dropped: reconnect and carry on
            # (saved matches are skipped, fetched ones come from the cache)
            if attempt == RECONNECTS:
                raise
            print(f"  ! database connection lost ({e}); reconnecting in 30s ({attempt}/{RECONNECTS - 1})", file=sys.stderr, flush=True)
            time.sleep(30)
    print(f"done: {dict(stats)}; derived {d}; requests {fm.requests_made}")


def load_espn(conn, es: Espn, comps, days: list[dt.date], stats: Counter, verbose: bool = False) -> None:
    """Every finished match on these days from ESPN. Raises Blocked / Abort to stop the run."""
    ids = EspnIds(conn)
    consecutive_errors = 0
    for comp in comps:  # leagues come first, so a cup can tell which clubs are top-flight
        for day in days:
            for ev in es.scoreboard(comp.espn, day).get("events") or []:
                if not ev["status"]["type"].get("completed"):
                    continue
                try:
                    with conn.transaction():  # savepoint: one bad match doesn't sink the day
                        outcome = load_espn_event(conn, es, ids, comp, ev)
                except SkipMatch:
                    stats["skipped"] += 1
                    continue
                except Blocked:
                    raise
                except Exception as e:
                    stats["errors"] += 1
                    consecutive_errors += 1
                    print(f"  x espn {ev['id']}: {e!r}", file=sys.stderr, flush=True)
                    if consecutive_errors >= MAX_CONSECUTIVE_ERRORS:
                        raise Abort(f"{consecutive_errors} failures in a row, last: {e!r}")
                    continue
                consecutive_errors = 0
                stats[outcome] += 1
                if verbose:
                    print(f"  {outcome}: {ev['name']} ({day})", flush=True)
            conn.commit()
        print(f"{comp.name}: {days[0]}..{days[-1]}  (requests so far {es.requests_made})", flush=True)
    stats["new_teams"], stats["new_players"] = ids.created["team"], ids.created["player"]


def load_espn_event(conn, es: Espn, ids: EspnIds, comp, ev: dict) -> str:
    kick = kickoff_of(ev["date"])
    home, away = ids.teams(comp.id, ev, create=False)
    if comp.league_for_teams and not ids.in_league(comp.league_for_teams, (home, away), kick):
        return "other_cup_game"  # two lower-league clubs (or a club we couldn't place)
    pm = parse_espn(es.summary(comp.espn, ev["id"]), comp.id, season_label(current_start_year(kick.date())))
    raw_home, raw_away = pm.match["home_team_id"], pm.match["away_team_id"]
    existing = ids.existing_match(home, away, kick) if home and away else None
    if existing is not None and existing < MATCH_BASE:  # already loaded from FotMob: only learn its player ids
        ids.players(pm, {raw_home: home, raw_away: away}, create=False, same_match=existing)
        return "linked"
    home, away = ids.teams(comp.id, ev, create=True)
    teams = {raw_home: home, raw_away: away}
    existing = ids.existing_match(home, away, kick)  # teams can first be pinned just above
    if existing is not None and existing < MATCH_BASE:
        ids.players(pm, teams, create=False, same_match=existing)
        return "linked"
    apply_ids(pm, teams, ids.players(pm, teams, create=True))
    save_match(conn, pm)
    return pm.match["detail_level"]


def update_espn(args) -> None:
    keep_awake()
    es = Espn(delay=args.delay)
    comps = [BY_ID[c] for c in args.comp] if args.comp else COMPETITIONS
    today = dt.datetime.now(dt.timezone.utc).date()
    since = dt.date.fromisoformat(args.since) if args.since else today - dt.timedelta(days=7)
    days = [since + dt.timedelta(days=i) for i in range((today - since).days + 1)]
    stats = Counter()
    with psycopg.connect(db_url()) as conn:
        migrate(conn)
        ensure_competitions(conn)
        conn.commit()
        try:
            load_espn(conn, es, comps, days, stats, args.verbose)
        except (Blocked, Abort) as e:
            conn.commit()
            print(f"stopped: {e}. Loaded so far: {dict(stats)}", file=sys.stderr, flush=True)
            sys.exit(2)
        d = derive(conn)
        conn.commit()
    print(f"done: {dict(stats)}; derived {d}; requests {es.requests_made}")


def reload_from_cache(args) -> None:
    """Rebuild the database from cached JSON only (after a parser change)."""
    stats = Counter()
    with psycopg.connect(db_url()) as conn:
        migrate(conn)
        ensure_competitions(conn)
        for comp in COMPETITIONS:
            for season in seasons_for(comp, current_start_year()):
                p = CACHE / "leagues" / f"{comp.id}_{season.replace('/', '-')}.json.gz"
                if not p.exists():
                    continue
                league = json.load(gzip.open(p, "rt", encoding="utf-8"))
                for m in (league.get("fixtures") or {}).get("allMatches") or []:
                    mp = CACHE / "matches" / f"{m['id']}.json.gz"
                    if not mp.exists():
                        continue
                    try:
                        pm = parse_match(json.load(gzip.open(mp, "rt", encoding="utf-8")), comp.id, season, m)
                    except SkipMatch:
                        continue
                    save_match(conn, pm)
                    stats["loaded"] += 1
            conn.commit()
        d = derive(conn)
        conn.commit()
    print(f"reloaded {dict(stats)}; derived {d}")


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="previouslyon")
    ap.add_argument("mode", choices=["backfill", "update", "reload", "derive"])
    ap.add_argument("--comp", type=int, action="append", help="FotMob competition id (repeatable)")
    ap.add_argument("--season", action="append", help="e.g. 2016/2017 (repeatable)")
    ap.add_argument("--limit", type=int, help="max matches per competition-season (testing)")
    ap.add_argument("--delay", type=float, default=2.0, help="seconds between requests")
    ap.add_argument("--since", help="update: first day to fetch from ESPN, YYYY-MM-DD (default: 7 days ago)")
    ap.add_argument("-v", "--verbose", action="store_true")
    args = ap.parse_args(argv)
    if args.mode == "update":
        update_espn(args)
    elif args.mode == "derive":
        with psycopg.connect(db_url()) as conn:
            migrate(conn)
            print(f"derived {derive(conn)}")
    elif args.mode == "reload":
        reload_from_cache(args)
    else:
        run(args)


if __name__ == "__main__":
    main()
