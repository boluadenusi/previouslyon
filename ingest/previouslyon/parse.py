"""Turn one FotMob matchDetails payload into rows for the database.

Fixes for gaps in older cup data are applied here:
  * minutes missing -> derived from the lineup, sub times and red cards
  * assist given only as a name -> resolved to a player id via that team's lineup
  * lineup missing -> players who scored or were booked still get a row (started/minutes unknown)
Coaches missing from a match are filled later in SQL, from the club's surrounding matches.
"""
from __future__ import annotations

import unicodedata
from dataclasses import dataclass, field


@dataclass
class ParsedMatch:
    match: dict
    teams: dict[int, dict] = field(default_factory=dict)
    players: dict[int, str] = field(default_factory=dict)
    coaches: dict[int, str] = field(default_factory=dict)
    team_matches: list[dict] = field(default_factory=list)
    player_matches: list[dict] = field(default_factory=list)
    events: list[dict] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def _norm(name: str | None) -> str:
    if not name:
        return ""
    s = unicodedata.normalize("NFKD", name)
    return "".join(c for c in s if not unicodedata.combining(c)).lower().strip()


def _int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def _stat(p: dict, name: str):
    for g in p.get("stats") or []:
        v = (g.get("stats") or {}).get(name)
        if v is not None:
            return (v.get("stat") or {}).get("value")
    return None


class SkipMatch(Exception):
    """Match that shouldn't be stored (cancelled, not played, no teams)."""


def parse_match(data: dict, competition_id: int, season: str, fixture: dict | None = None,
                *, use_fotmob_minutes: bool = True) -> ParsedMatch:
    general = data.get("general") or {}
    header = data.get("header") or {}
    status = header.get("status") or {}
    content = data.get("content") or {}
    if status.get("cancelled") or not status.get("finished"):
        raise SkipMatch("not finished")
    hteams = header.get("teams") or []
    if len(hteams) != 2:
        raise SkipMatch("teams missing")
    home, away = hteams
    home_id, away_id = _int(home.get("id")), _int(away.get("id"))
    if not home_id or not away_id:
        raise SkipMatch("team id missing")

    fixture = fixture or {}
    pm = ParsedMatch(match={})
    short = {_int((fixture.get("home") or {}).get("id")): (fixture.get("home") or {}).get("shortName"),
             _int((fixture.get("away") or {}).get("id")): (fixture.get("away") or {}).get("shortName")}
    for t, tid in ((home, home_id), (away, away_id)):
        pm.teams[tid] = {"id": tid, "name": t.get("name"), "short_name": short.get(tid)}

    reason = status.get("reason") or {}
    key = reason.get("shortKey") or ""
    decided_by, hp, ap = "regular", None, None
    if status.get("awarded"):
        decided_by = "awarded"
    elif key.startswith("penalties"):
        decided_by = "penalties"
        pens = reason.get("penalties") or [None, None]
        hp, ap = _int(pens[0]), _int(pens[1])
    elif key.startswith("afterextratime"):
        decided_by = "extra_time"
    match_len = 120 if decided_by in ("extra_time", "penalties") else 90

    hs, as_ = _int(home.get("score")), _int(away.get("score"))
    if hs is None or as_ is None:
        raise SkipMatch("score missing")
    mid = _int(general.get("matchId"))
    kickoff = status.get("utcTime") or general.get("matchTimeUTCDate")

    # ---- lineups ----------------------------------------------------------
    lineup = content.get("lineup") or {}
    side_of: dict[int, int] = {}          # player id -> team id
    started: dict[int, bool] = {}
    sub_on: dict[int, int] = {}
    sub_off: dict[int, int] = {}
    rating: dict[int, float] = {}
    names_by_team: dict[int, dict[str, int]] = {home_id: {}, away_id: {}}
    starters_count = {home_id: 0, away_id: 0}
    coach_of: dict[int, int] = {}
    for side, tid in (("homeTeam", home_id), ("awayTeam", away_id)):
        t = lineup.get(side) or {}
        c = t.get("coach") or {}
        if _int(c.get("id")):
            coach_of[tid] = _int(c["id"])
            pm.coaches[coach_of[tid]] = c.get("name")
        for group, is_starter in (("starters", True), ("subs", False)):
            for p in t.get(group) or []:
                pid = _int(p.get("id"))
                if not pid:
                    continue
                pm.players[pid] = p.get("name")
                side_of[pid] = tid
                started[pid] = is_starter
                starters_count[tid] += is_starter
                names_by_team[tid][_norm(p.get("name"))] = pid
                perf = p.get("performance") or {}
                if perf.get("rating") is not None:
                    rating[pid] = perf["rating"]
                for se in perf.get("substitutionEvents") or []:
                    tm = _int(se.get("time"))
                    if se.get("type") == "subIn" and tm is not None:
                        sub_on[pid] = tm
                    elif se.get("type") == "subOut" and tm is not None:
                        sub_off[pid] = tm
    full_lineups = starters_count[home_id] == 11 and starters_count[away_id] == 11

    # ---- player stats (minutes, assists) -----------------------------------
    ps_minutes: dict[int, int] = {}
    ps_assists: dict[int, int] = {}
    for pid_s, p in (content.get("playerStats") or {}).items():
        pid = _int(pid_s) or _int(p.get("id"))
        if not pid:
            continue
        pm.players.setdefault(pid, p.get("name"))
        if pid not in side_of and _int(p.get("teamId")) in (home_id, away_id):
            side_of[pid] = _int(p.get("teamId"))
        m = _stat(p, "Minutes played")
        if m is not None and use_fotmob_minutes:
            ps_minutes[pid] = int(m)
        a = _stat(p, "Assists")
        if a:
            ps_assists[pid] = int(a)

    # ---- events -------------------------------------------------------------
    stats: dict[int, dict] = {}

    def row(pid: int) -> dict:
        return stats.setdefault(pid, {"goals": 0, "penalty_goals": 0, "headed_goals": 0,
                                      "free_kick_goals": 0, "own_goals": 0, "assists": 0,
                                      "penalties_missed": 0, "yellow_cards": 0, "red_cards": 0})

    def resolve_name(name: str | None, tid: int | None) -> int | None:
        n = _norm(name)
        if not n:
            return None
        pools = [names_by_team.get(tid, {})] if tid else []
        pools += [names_by_team[home_id], names_by_team[away_id]]
        for pool in pools:
            if n in pool:
                return pool[n]
        last = n.split()[-1]
        for pool in pools:
            hits = [pid for nm, pid in pool.items() if nm.split() and nm.split()[-1] == last]
            if len(hits) == 1:
                return hits[0]
        return None

    sent_off: dict[int, int] = {}
    on_pitch = {pid for pid, s in started.items() if s}
    events_raw = ((content.get("matchFacts") or {}).get("events") or {}).get("events") or []
    seq = 0
    event_goals = 0
    added_board: dict[int, int] = {}  # period end minute (45, 90, 105, 120) -> minutes announced
    for e in events_raw:
        etype = e.get("type")
        if etype == "AddedTime":
            end, mins = _int(e.get("time")), _int(e.get("minutesAddedInput"))
            if end in (45, 90, 105, 120) and mins is not None and 0 <= mins <= 30:
                added_board[end] = mins
            continue
        if e.get("isPenaltyShootoutEvent") or etype not in ("Goal", "Card", "MissedPenalty", "Substitution"):
            continue
        minute = _int(e.get("time")) or 0
        added = _int(e.get("overloadTime")) or None
        team_for_event = home_id if e.get("isHome") else away_id
        pid = _int(e.get("playerId")) or _int((e.get("player") or {}).get("id"))
        pname = (e.get("player") or {}).get("name")
        if pid and pname:
            pm.players.setdefault(pid, pname)

        if etype == "Substitution":
            swap = [s for s in (e.get("swap") or []) if _int(s.get("id"))]
            if len(swap) != 2:
                continue
            a, b = _int(swap[0]["id"]), _int(swap[1]["id"])
            p_in, p_out = (a, b) if (b in on_pitch or a not in on_pitch) else (b, a)
            on_pitch.discard(p_out)
            on_pitch.add(p_in)
            for s in swap:
                pm.players.setdefault(_int(s["id"]), s.get("name"))
            seq += 1
            pm.events.append({"seq": seq, "minute": minute, "added_minute": added, "type": "sub",
                              "team_id": team_for_event, "player_id": p_in, "related_id": p_out})
            side_of.setdefault(p_in, team_for_event)
            side_of.setdefault(p_out, team_for_event)
            continue

        if not pid:
            if etype == "Goal":
                event_goals += 1
                pm.warnings.append(f"goal at {minute}' without player id")
            continue

        if etype == "Goal":
            event_goals += 1
            r = row(pid)
            desc = (e.get("goalDescriptionKey") or "").lower()
            if e.get("ownGoal"):
                r["own_goals"] += 1
                etype_db = "own_goal"
                side_of.setdefault(pid, away_id if team_for_event == home_id else home_id)
                assist_id = None
            else:
                r["goals"] += 1
                etype_db = "goal"
                if desc == "penalty":
                    r["penalty_goals"] += 1
                    etype_db = "penalty_goal"
                elif desc == "header":
                    r["headed_goals"] += 1
                elif desc in ("direct_free_kick", "freekick", "free_kick"):
                    r["free_kick_goals"] += 1
                side_of.setdefault(pid, team_for_event)
                assist_id = _int(e.get("assistPlayerId"))
                if not assist_id and (e.get("assistInput") or e.get("assistStr")):
                    name = e.get("assistInput") or (e.get("assistStr") or "").replace("assist by", "").strip()
                    assist_id = resolve_name(name, team_for_event)
                    if not assist_id:
                        pm.warnings.append(f"assist '{name}' at {minute}' not matched to lineup")
                if assist_id:
                    row(assist_id)["assists"] += 1
                    side_of.setdefault(assist_id, team_for_event)
            seq += 1
            pm.events.append({"seq": seq, "minute": minute, "added_minute": added, "type": etype_db,
                              "team_id": side_of.get(pid), "player_id": pid, "related_id": assist_id})
        elif etype == "Card":
            card = e.get("card")
            r = row(pid)
            if card == "Yellow":
                r["yellow_cards"] += 1
                t = "yellow"
            elif card in ("YellowRed", "Red"):
                r["red_cards"] += 1
                t = "second_yellow" if card == "YellowRed" else "red"
                sent_off[pid] = minute
                on_pitch.discard(pid)
            else:
                continue
            side_of.setdefault(pid, team_for_event)
            seq += 1
            pm.events.append({"seq": seq, "minute": minute, "added_minute": added, "type": t,
                              "team_id": side_of.get(pid), "player_id": pid, "related_id": None})
        elif etype == "MissedPenalty":
            row(pid)["penalties_missed"] += 1
            side_of.setdefault(pid, team_for_event)
            seq += 1
            pm.events.append({"seq": seq, "minute": minute, "added_minute": added, "type": "missed_penalty",
                              "team_id": side_of.get(pid), "player_id": pid, "related_id": None})

    # assists: FotMob's per-player stats sometimes have assists the timeline lacks
    for pid, a in ps_assists.items():
        if a > row(pid)["assists"]:
            row(pid)["assists"] = a

    goals_match = event_goals == hs + as_
    if full_lineups and goals_match:
        detail = "full"
    elif goals_match:
        detail = "events"
    else:
        detail = "score"
        pm.warnings.append(f"goal events {event_goals} != score {hs + as_}")
    if detail != "full" and starters_count[home_id] + starters_count[away_id]:
        pm.warnings.append(f"partial lineups {starters_count[home_id]}+{starters_count[away_id]}")

    pm.match = {"id": mid, "competition_id": competition_id, "season": season,
                "round": str(general.get("matchRound") or fixture.get("round") or "") or None,
                "kickoff": kickoff, "home_team_id": home_id, "away_team_id": away_id,
                "home_score": hs, "away_score": as_, "decided_by": decided_by,
                "home_pens": hp, "away_pens": ap, "aggregate": status.get("aggregatedStr"),
                "detail_level": detail,
                "added_h1": added_board.get(45), "added_h2": added_board.get(90),
                "added_et1": added_board.get(105), "added_et2": added_board.get(120)}
    for ev in pm.events:
        ev["match_id"] = mid

    for tid, opp, gf, ga, is_home in ((home_id, away_id, hs, as_, True), (away_id, home_id, as_, hs, False)):
        res = "W" if gf > ga else "L" if gf < ga else "D"
        so = None
        if decided_by == "penalties" and hp is not None and ap is not None:
            mine, theirs = (hp, ap) if is_home else (ap, hp)
            so = mine > theirs
        pm.team_matches.append({"match_id": mid, "team_id": tid, "opponent_id": opp, "is_home": is_home,
                                "kickoff": kickoff, "competition_id": competition_id,
                                "goals_for": gf, "goals_against": ga, "result": res, "shootout_won": so,
                                "coach_id": coach_of.get(tid), "coach_source": "fotmob" if tid in coach_of else None})

    # ---- player rows ----------------------------------------------------------
    everyone = set(started) | set(stats) | set(ps_minutes)
    for pid in everyone:
        tid = side_of.get(pid)
        if tid not in (home_id, away_id):
            pm.warnings.append(f"player {pid} without team, skipped")
            continue
        if full_lineups and pid not in started and pid not in ps_minutes:
            continue  # booked but not in either squad: bench staff, keep only the event
        mins, src = None, None
        if pid in ps_minutes:
            mins, src = ps_minutes[pid], "fotmob"
        elif pid in started:
            if started[pid]:
                start_t = 0
            else:
                start_t = sub_on.get(pid)
            if start_t is None:
                mins = 0
            else:
                end_t = min(sub_off.get(pid, match_len), sent_off.get(pid, match_len), match_len)
                mins = max(0, end_t - start_t)
            src = "derived"
        s = row(pid)
        pm.player_matches.append({"match_id": mid, "player_id": pid, "team_id": tid, "kickoff": kickoff,
                                  "competition_id": competition_id,
                                  "started": started.get(pid), "minutes": mins, "minutes_source": src,
                                  "rating": rating.get(pid), **s})
        pm.players.setdefault(pid, f"player {pid}")
    pm.players = {k: (v or f"player {k}") for k, v in pm.players.items() if k}
    return pm
