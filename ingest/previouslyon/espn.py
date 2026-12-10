"""ESPN's public soccer JSON (site.api.espn.com): the daily update's source since FotMob
closed its API to us (HTTP 401 from Dec 2026).

Unofficial and undocumented, so it can change or close the same way. It has no coaches,
and board added time is only in the commentary text.

ESPN ids are not ours. `EspnIds` maps them onto the FotMob ids already in the database
(through a match both sources have, else the same name at the same club) and gives
anything new an id of ID_BASE + the ESPN id, so it can never collide with a FotMob id.
"""
from __future__ import annotations

import datetime as dt
import gzip
import json
import random
import re
import time
from pathlib import Path

import requests

from .competitions import BY_ID
from .fetch import CACHE, UA, Blocked
from .parse import ParsedMatch, SkipMatch, _int, _norm

BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer"
ID_BASE = 1_000_000_000         # our team / player id for one FotMob never had
MATCH_BASE = 10_000_000_000     # our match id = MATCH_BASE + ESPN event id

FINISHED = {"STATUS_FULL_TIME": "regular", "STATUS_FINAL": "regular",
            "STATUS_FINAL_AET": "extra_time", "STATUS_FINAL_PEN": "penalties",
            "STATUS_FORFEIT": "awarded", "STATUS_AWARDED": "awarded"}
GOALS = {"Goal": None, "Goal - Header": "headed_goals", "Goal - Volley": None,
         "Goal - Free-kick": "free_kick_goals", "Penalty - Scored": "penalty_goals"}
MISSED_PENALTY = {"Penalty - Missed", "Penalty - Saved"}
CLOCK = re.compile(r"(\d+)'(?:\+(\d+)')?")
ADDED = re.compile(r"announced (\d+) minutes? of added time", re.I)
ASSIST = re.compile(r"Assisted by (.+?)(?: with | following |\.|$)")


class Espn:
    def __init__(self, delay: float = 1.0, cache_dir: Path = CACHE / "espn"):
        self.delay = delay
        self.cache_dir = cache_dir
        self.session = requests.Session()
        self.session.headers["User-Agent"] = UA
        self._last = 0.0
        self.requests_made = 0

    def _get(self, url: str, params: dict | None = None):
        for attempt in range(5):
            wait = self.delay + random.uniform(0, 0.5) - (time.time() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.time()
            self.requests_made += 1
            try:
                r = self.session.get(url, params=params, timeout=30)
            except requests.RequestException:
                time.sleep(10 * (attempt + 1))
                continue
            if r.status_code == 200:
                return r.json()
            if r.status_code in (401, 403):
                raise Blocked(f"HTTP {r.status_code} from {url}")
            if r.status_code in (429, 500, 502, 503, 504):
                time.sleep(30 * (attempt + 1))
                continue
            r.raise_for_status()
        raise RuntimeError(f"giving up on {url} {params}")

    def scoreboard(self, code: str, day: dt.date) -> dict:
        # one day per request: a date range ("20261101-20261130") returns HTTP 400
        return self._get(f"{BASE}/{code}/scoreboard", {"dates": day.strftime("%Y%m%d")})

    def summary(self, code: str, event_id) -> dict:
        data = self._get(f"{BASE}/{code}/summary", {"event": event_id})
        st = data["header"]["competitions"][0]["status"]["type"]
        if st.get("completed"):  # kept for tests and debugging; the update always refetches
            p = self.cache_dir / f"{event_id}.json.gz"
            p.parent.mkdir(parents=True, exist_ok=True)
            with gzip.open(p, "wt", encoding="utf-8") as f:
                json.dump(data, f)
        return data


# ---- parsing (pure: ESPN ids in, no database) ----------------------------------

def kickoff_of(s: str) -> dt.datetime:
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def _clock(e: dict) -> tuple[int, int | None]:
    m = CLOCK.match(((e.get("clock") or e.get("time") or {}).get("displayValue")) or "")
    return (int(m[1]), int(m[2]) if m[2] else None) if m else (0, None)


def parse_espn(data: dict, competition_id: int, season: str) -> ParsedMatch:
    comp = data["header"]["competitions"][0]
    status = comp["status"]["type"].get("name", "")
    if status not in FINISHED:
        raise SkipMatch(f"status {status}")
    decided_by = FINISHED[status]
    sides = {c.get("homeAway"): c for c in comp.get("competitors") or []}
    if set(sides) != {"home", "away"}:
        raise SkipMatch("teams missing")
    home, away = sides["home"], sides["away"]
    home_id, away_id = _int(home["team"]["id"]), _int(away["team"]["id"])
    hs, as_ = _int(home.get("score")), _int(away.get("score"))
    if hs is None or as_ is None:
        raise SkipMatch("score missing")
    hp = ap = None
    if decided_by == "penalties":
        hp, ap = _int(home.get("shootoutScore")), _int(away.get("shootoutScore"))
    match_len = 120 if decided_by in ("extra_time", "penalties") else 90
    mid = MATCH_BASE + int(data["header"]["id"])
    kickoff = kickoff_of(comp["date"])

    pm = ParsedMatch(match={})
    for c, tid in ((home, home_id), (away, away_id)):
        pm.teams[tid] = {"id": tid, "name": c["team"].get("displayName"),
                         "short_name": c["team"].get("shortDisplayName")}

    # ---- lineups -------------------------------------------------------------------
    side_of: dict[int, int] = {}
    started: dict[int, bool] = {}
    for r in data.get("rosters") or []:
        tid = _int((r.get("team") or {}).get("id"))
        for p in r.get("roster") or []:
            pid = _int((p.get("athlete") or {}).get("id"))
            if not pid or tid not in (home_id, away_id):
                continue
            pm.players[pid] = p["athlete"].get("displayName")
            side_of[pid] = tid
            started[pid] = bool(p.get("starter"))
    starters = {t: sum(started[p] for p in started if side_of[p] == t) for t in (home_id, away_id)}
    full_lineups = starters[home_id] == 11 and starters[away_id] == 11

    def by_name(name: str, tid: int | None) -> int | None:
        hits = [p for p, n in pm.players.items() if _norm(n) == _norm(name) and (tid is None or side_of.get(p) == tid)]
        return hits[0] if len(hits) == 1 else None

    # ---- events --------------------------------------------------------------------
    stats: dict[int, dict] = {}

    def row(pid: int) -> dict:
        return stats.setdefault(pid, {"goals": 0, "penalty_goals": 0, "headed_goals": 0,
                                      "free_kick_goals": 0, "own_goals": 0, "assists": 0,
                                      "penalties_missed": 0, "yellow_cards": 0, "red_cards": 0})

    sub_on: dict[int, int] = {}
    sub_off: dict[int, int] = {}
    sent_off: dict[int, int] = {}
    event_goals = 0

    def add(minute, added, etype, team, pid, related=None):
        pm.events.append({"match_id": mid, "seq": len(pm.events) + 1, "minute": minute, "added_minute": added,
                          "type": etype, "team_id": team, "player_id": pid, "related_id": related})

    for e in data.get("keyEvents") or []:
        if e.get("shootout"):
            continue
        t = (e.get("type") or {}).get("text") or ""
        minute, added = _clock(e)
        parts = []
        for p in e.get("participants") or []:
            pid = _int((p.get("athlete") or {}).get("id"))
            if pid:
                parts.append(pid)
                pm.players.setdefault(pid, p["athlete"].get("displayName"))
        ev_team = _int((e.get("team") or {}).get("id"))

        if t == "Substitution":
            if len(parts) != 2:
                continue
            p_in, p_out = parts
            sub_on[p_in], sub_off[p_out] = minute, minute
            team = side_of.get(p_in) or side_of.get(p_out) or ev_team
            side_of.setdefault(p_in, team)
            side_of.setdefault(p_out, team)
            add(minute, added, "sub", team, p_in, p_out)
            continue
        if t not in GOALS and t not in MISSED_PENALTY and t not in ("Own Goal", "Yellow Card", "Red Card"):
            continue
        if t in GOALS or t == "Own Goal":
            event_goals += 1
        if not parts:
            pm.warnings.append(f"{t} at {minute}' without player id")
            continue
        pid = parts[0]
        r = row(pid)
        if t == "Own Goal":
            r["own_goals"] += 1
            add(minute, added, "own_goal", side_of.get(pid), pid)
        elif t in GOALS:
            r["goals"] += 1
            if GOALS[t]:
                r[GOALS[t]] += 1
            side_of.setdefault(pid, ev_team)
            assist = parts[1] if len(parts) > 1 else None
            m = ASSIST.search(e.get("text") or "")
            if not assist and m:
                assist = by_name(m[1], side_of.get(pid))
                if not assist:
                    pm.warnings.append(f"assist '{m[1]}' at {minute}' not matched to lineup")
            if assist:
                row(assist)["assists"] += 1
            add(minute, added, "penalty_goal" if t == "Penalty - Scored" else "goal", side_of.get(pid), pid, assist)
        elif t in MISSED_PENALTY:
            r["penalties_missed"] += 1
            side_of.setdefault(pid, ev_team)
            add(minute, added, "missed_penalty", side_of.get(pid), pid)
        elif t == "Yellow Card":
            r["yellow_cards"] += 1
            side_of.setdefault(pid, ev_team)
            add(minute, added, "yellow", side_of.get(pid), pid)
        else:  # Red Card
            r["red_cards"] += 1
            second = (e.get("text") or "").lower().startswith("second yellow")
            sent_off[pid] = minute
            side_of.setdefault(pid, ev_team)
            add(minute, added, "second_yellow" if second else "red", side_of.get(pid), pid)

    # board added time: "Fourth official has announced 3 minutes of added time." at 45', 90', 105', 120'
    board: dict[int, int] = {}
    for c in data.get("commentary") or []:
        m = ADDED.search(c.get("text") or "")
        if m:
            board[_clock(c)[0]] = int(m[1])

    goals_match = event_goals == hs + as_
    detail = "full" if full_lineups and goals_match else "events" if goals_match else "score"
    if not goals_match:
        pm.warnings.append(f"goal events {event_goals} != score {hs + as_}")

    pm.match = {"id": mid, "competition_id": competition_id, "season": season, "round": None,
                "kickoff": kickoff, "home_team_id": home_id, "away_team_id": away_id,
                "home_score": hs, "away_score": as_, "decided_by": decided_by,
                "home_pens": hp, "away_pens": ap, "aggregate": None, "detail_level": detail,
                "added_h1": board.get(45), "added_h2": board.get(90),
                "added_et1": board.get(105), "added_et2": board.get(120)}

    for tid, opp, gf, ga, is_home in ((home_id, away_id, hs, as_, True), (away_id, home_id, as_, hs, False)):
        so = None
        if hp is not None and ap is not None:
            so = (hp > ap) if is_home else (ap > hp)
        pm.team_matches.append({"match_id": mid, "team_id": tid, "opponent_id": opp, "is_home": is_home,
                                "kickoff": kickoff, "competition_id": competition_id, "goals_for": gf,
                                "goals_against": ga, "result": "W" if gf > ga else "L" if gf < ga else "D",
                                "shootout_won": so, "coach_id": None, "coach_source": None})

    for pid in set(started) | set(stats):
        tid = side_of.get(pid)
        if tid not in (home_id, away_id):
            pm.warnings.append(f"player {pid} without team, skipped")
            continue
        if full_lineups and pid not in started:
            continue  # booked but not in either squad: bench staff, keep only the event
        mins = None
        if pid in started:
            start = 0 if started[pid] else sub_on.get(pid)
            mins = 0 if start is None else max(0, min(sub_off.get(pid, match_len), sent_off.get(pid, match_len),
                                                       match_len) - start)
        pm.player_matches.append({"match_id": mid, "player_id": pid, "team_id": tid, "kickoff": kickoff,
                                  "competition_id": competition_id, "started": started.get(pid),
                                  "minutes": mins, "minutes_source": "derived" if mins is not None else None,
                                  "rating": None, **row(pid)})
    pm.players = {k: (v or f"player {k}") for k, v in pm.players.items() if k}
    return pm


def apply_ids(pm: ParsedMatch, teams: dict[int, int], players: dict[int, int]) -> None:
    """Rewrite a parsed match from ESPN ids to ours, in place. Teams we already had keep their stored names."""
    t = lambda i: teams.get(i, i) if i is not None else None  # noqa: E731
    p = lambda i: players.get(i, i) if i is not None else None  # noqa: E731
    pm.teams = {t(k): {**v, "id": t(k)} for k, v in pm.teams.items() if t(k) >= ID_BASE}
    pm.players = {p(k): v for k, v in pm.players.items()}
    pm.match["home_team_id"], pm.match["away_team_id"] = t(pm.match["home_team_id"]), t(pm.match["away_team_id"])
    for r in pm.team_matches:
        r["team_id"], r["opponent_id"] = t(r["team_id"]), t(r["opponent_id"])
    for r in pm.player_matches:
        r["player_id"], r["team_id"] = p(r["player_id"]), t(r["team_id"])
    for e in pm.events:
        e["team_id"], e["player_id"], e["related_id"] = t(e["team_id"]), p(e["player_id"]), p(e["related_id"])


# ---- id matching (database) -----------------------------------------------------

_DROP = {"fc", "afc", "cf", "sc", "ac", "as", "ssc", "sv", "fk", "sk", "the"}


_FOLD = str.maketrans({"ø": "o", "Ø": "o", "æ": "ae", "Æ": "ae", "ß": "ss", "đ": "d", "Đ": "d",
                       "ł": "l", "Ł": "l", "ı": "i", "œ": "oe"})  # letters NFKD doesn't take apart


def name_key(s: str | None, *, team: bool = False) -> str:
    raw = (s or "").translate(_FOLD)
    for umlaut, plain in (("ä", "a"), ("ö", "o"), ("ü", "u"), ("Ä", "a"), ("Ö", "o"), ("Ü", "u")):
        raw = raw.replace(umlaut, plain)
    folded = re.sub(r"(?<=[aou])e", "", _norm(raw))  # "Mittelstaedt" = "Mittelstädt": both become "mittelstadt"
    words = re.sub(r"[.'’]", "", folded.replace("&", " and ").replace("-", " ")).split()
    return " ".join(w for w in words if not (team and w in _DROP))


def _one(hits: set[int]) -> int | None:
    return next(iter(hits)) if len(hits) == 1 else None


def pick(name: str, candidates: list[tuple[int, str]], *, loose: bool = True) -> int | None:
    """The one candidate with this name. Tiers, each needing a single hit, stopping at the first tier with any:
    same name; same words in another order ("Kim Min-Jae" / "Min-Jae Kim"); and, when loose (a small pool:
    one club's squad), one name inside the other ("Yeray" / "Yeray Alvarez") or the same surname."""
    key = name_key(name)
    words = set(key.split())
    cands = [(i, name_key(n)) for i, n in candidates]
    tiers = [lambda k: k == key, lambda k: set(k.split()) == words]
    if loose:
        tiers += [lambda k: bool(words) and (words <= set(k.split()) or set(k.split()) <= words) and bool(k),
                  lambda k: bool(k) and bool(key) and k.split()[-1] == key.split()[-1]]
    for match in tiers:
        hits = {i for i, k in cands if match(k)}
        if hits:
            return _one(hits)
    return None


def team_pick(names: list[str | None], candidates: list[tuple[int, str]]) -> int | None:
    """Same club name (either of ESPN's two), else one name's words inside the other's ("LASK Linz" / "LASK")."""
    keys = {k for n in names if (k := name_key(n, team=True))}
    cands = [(i, name_key(n, team=True)) for i, n in candidates]
    hits = {i for i, k in cands if k in keys}
    if hits:
        return _one(hits)
    for key in keys:
        w = set(key.split())
        hits |= {i for i, k in cands if k and (w <= set(k.split()) or set(k.split()) <= w)
                 and len("".join(w & set(k.split()))) >= 4}
    return _one(hits)


class EspnIds:
    def __init__(self, conn):
        self.conn = conn
        self.map = {"team": {}, "player": {}}
        for kind, eid, our in conn.execute("SELECT kind, espn_id, id FROM espn_ids").fetchall():
            self.map[kind][eid] = our
        self.taken = {k: set(v.values()) for k, v in self.map.items()}
        self._names = None
        self._tn: dict[int | None, list] = {}
        self.created = {"team": 0, "player": 0}

    def _save(self, kind: str, eid: int, our: int) -> int:
        self.conn.execute("INSERT INTO espn_ids (kind, espn_id, id) VALUES (%s,%s,%s) ON CONFLICT DO NOTHING",
                          (kind, eid, our))
        self.map[kind][eid] = our
        self.taken[kind].add(our)
        return our

    # teams --------------------------------------------------------------------
    def teams(self, comp_id: int, ev: dict, *, create: bool) -> tuple[int | None, int | None]:
        """Our ids for a scoreboard event's home and away teams (None = unknown and create=False).

        A copy of the match already loaded from FotMob (same competition, kick-off within 3h, same score)
        settles it; a club-name guess only breaks ties between such copies, or stands alone when there is none.
        """
        sides = {c["homeAway"]: c for c in ev["competitions"][0]["competitors"]}
        eids = [_int(sides[s]["team"]["id"]) for s in ("home", "away")]
        saved = [self.map["team"].get(e) for e in eids]
        guess = list(saved)
        for i, s in enumerate(("home", "away")):
            if guess[i] is None:
                t = sides[s]["team"]
                c = self._name_guess(comp_id, [t.get("displayName"), t.get("shortDisplayName")])
                guess[i] = c if c not in self.taken["team"] else None
        ours = guess
        if None in saved:
            kick = kickoff_of(ev["date"])
            score = (_int(sides["home"].get("score")), _int(sides["away"].get("score")))
            hits = [r for r in self.conn.execute(
                """SELECT home_team_id, away_team_id FROM matches
                    WHERE competition_id = %s AND id < %s AND home_score = %s AND away_score = %s
                      AND kickoff BETWEEN %s AND %s""",
                (comp_id, MATCH_BASE, *score, kick - dt.timedelta(hours=3), kick + dt.timedelta(hours=3))).fetchall()
                if all(o is None or o == r[i] for i, o in enumerate(saved))]
            if len(hits) > 1:
                hits = [r for r in hits if all(g is None or g == r[i] for i, g in enumerate(guess))]
            if len(hits) == 1:
                ours = [saved[i] if saved[i] is not None else
                        (hits[0][i] if hits[0][i] not in self.taken["team"] else None) for i in range(2)]
        for i in range(2):
            if saved[i] is None and ours[i] is not None:
                self._save("team", eids[i], ours[i])
            elif ours[i] is None and create:
                ours[i] = self._save("team", eids[i], ID_BASE + eids[i])
                self.created["team"] += 1
        return ours[0], ours[1]

    def _name_guess(self, comp_id: int, names: list[str | None]) -> int | None:
        """Club-name match among clubs that played this competition: for a cup, its league's clubs first;
        for a UEFA competition, any club. (Not all clubs: "Hamburg" must not land on an amateur HEBC Hamburg.)"""
        comp = BY_ID.get(comp_id)
        pools = ([None] if comp is None or comp.kind == "uefa" else
                 [comp.league_for_teams, comp_id] if comp.league_for_teams else [comp_id])
        for pool in pools:
            hit = team_pick(names, self._team_names(pool))
            if hit is not None:
                return hit
        return None

    def _team_names(self, comp_id: int | None) -> list[tuple[int, str]]:
        if comp_id not in self._tn:
            rows = self.conn.execute(
                """SELECT DISTINCT t.id, n FROM teams t JOIN team_matches tm ON tm.team_id = t.id,
                          LATERAL (VALUES (t.name), (t.short_name)) v(n)
                    WHERE n IS NOT NULL AND t.id < %s AND tm.kickoff > now() - interval '800 days'
                      AND (%s::int IS NULL OR tm.competition_id = %s)""",
                (ID_BASE, comp_id, comp_id)).fetchall()
            self._tn[comp_id] = [(i, n) for i, n in rows]
        return self._tn[comp_id]

    def in_league(self, league_id: int, team_ids, kick: dt.datetime) -> bool:
        ids = [t for t in team_ids if t is not None]
        return bool(ids) and self.conn.execute(
            """SELECT 1 FROM team_matches WHERE competition_id = %s AND team_id = ANY(%s)
                  AND kickoff BETWEEN %s AND %s LIMIT 1""",
            (league_id, ids, kick - dt.timedelta(days=400), kick + dt.timedelta(days=1))).fetchone() is not None

    def existing_match(self, home: int, away: int, kick: dt.datetime) -> int | None:
        r = self.conn.execute(
            "SELECT id FROM matches WHERE home_team_id = %s AND away_team_id = %s AND kickoff BETWEEN %s AND %s",
            (home, away, kick - dt.timedelta(hours=3), kick + dt.timedelta(hours=3))).fetchone()
        return r[0] if r else None

    # players ------------------------------------------------------------------
    def players(self, pm: ParsedMatch, teams: dict[int, int], *, create: bool,
                same_match: int | None = None) -> dict[int, int]:
        """ESPN player id -> ours for everyone in a parsed (ESPN-id) match.

        same_match: a FotMob copy of this match; names are then matched within its squads only.
        Otherwise: the club's players of the last 800 days, then anyone of the last 1500 days
        with exactly this name (a transfer). Unmatched players get a new id when create=True.
        """
        side = {r["player_id"]: r["team_id"] for r in pm.player_matches}
        for e in pm.events:
            side.setdefault(e["player_id"], e["team_id"])
        pools: dict[int, list] = {}
        out = {}
        for eid, name in sorted(pm.players.items()):
            if eid in self.map["player"]:
                out[eid] = self.map["player"][eid]
                continue
            team = teams.get(side.get(eid))
            if team is not None and team not in pools:
                pools[team] = self.conn.execute(
                    "SELECT DISTINCT p.id, p.name FROM player_matches x JOIN players p ON p.id = x.player_id "
                    + ("WHERE x.match_id = %s AND x.team_id = %s" if same_match else
                       "WHERE x.team_id = %s AND x.kickoff > now() - interval '800 days' AND p.id < %s"),
                    (same_match, team) if same_match else (team, ID_BASE)).fetchall()
            free = lambda c: [(i, n) for i, n in c if i not in self.taken["player"]]  # noqa: E731
            hit = pick(name, free(pools.get(team, [])))
            if hit is None and not same_match:  # a transfer: exactly this name, anywhere
                key = name_key(name)
                exact = [i for i in self._player_names().get(key, []) if i not in self.taken["player"]]
                hit = exact[0] if len(exact) == 1 else None
            if hit is not None:
                out[eid] = self._save("player", eid, hit)
            elif create:
                out[eid] = self._save("player", eid, ID_BASE + eid)
                self.created["player"] += 1
        return out

    def _player_names(self) -> dict[str, list[int]]:
        if self._names is None:
            self._names = {}
            for i, n in self.conn.execute(
                    """SELECT DISTINCT p.id, p.name FROM players p JOIN player_matches x ON x.player_id = p.id
                        WHERE x.kickoff > now() - interval '1500 days' AND p.id < %s""", (ID_BASE,)).fetchall():
                self._names.setdefault(name_key(n), []).append(i)
        return self._names
