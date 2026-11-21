"""Parser tests.

Two kinds:
  * real matches from the local FotMob cache (data/cache, not in git): skipped if missing
  * small synthetic payloads for the tricky logic (subs, minutes, name-only assists)
"""
from __future__ import annotations

import gzip
import json
from pathlib import Path

import pytest

from previouslyon.parse import SkipMatch, parse_match

CACHE = Path(__file__).resolve().parents[2] / "data" / "cache" / "matches"


def cached(match_id: int) -> dict:
    p = CACHE / f"{match_id}.json.gz"
    if not p.exists():
        pytest.skip(f"match {match_id} not in local cache")
    with gzip.open(p, "rt", encoding="utf-8") as f:
        return json.load(f)


def player(pm, name: str) -> dict:
    pid = next(k for k, v in pm.players.items() if v == name)
    return next(r for r in pm.player_matches if r["player_id"] == pid)


def team_row(pm, name: str) -> dict:
    tid = next(t for t, v in pm.teams.items() if v["name"] == name)
    return next(r for r in pm.team_matches if r["team_id"] == tid)


# ---- real matches -------------------------------------------------------------

def test_penalty_shootout_kicks_are_not_goals():
    pm = parse_match(cached(4737562), 42, "2024/2025")  # Liverpool 0-1 PSG, PSG won 4-1 on pens
    m = pm.match
    assert (m["home_score"], m["away_score"], m["decided_by"]) == (0, 1, "penalties")
    assert (m["home_pens"], m["away_pens"]) == (1, 4)
    assert sum(r["goals"] for r in pm.player_matches) == 1
    assert team_row(pm, "Liverpool")["result"] == "L" and team_row(pm, "Liverpool")["shootout_won"] is False
    assert team_row(pm, "Paris Saint-Germain")["shootout_won"] is True


def test_stoppage_time_board_is_stored_per_half():
    pm = parse_match(cached(4193889), 47, "2023/2024")  # Man City 5-1 Wolves: "+4 minutes added" both halves
    m = pm.match
    assert (m["added_h1"], m["added_h2"], m["added_et1"], m["added_et2"]) == (4, 4, None, None)
    # the board entries are not events
    assert all(e["type"] != "AddedTime" for e in pm.events)
    et = parse_match(cached(4723905), 42, "2024/2025").match  # PSV 3-1 Juventus aet
    assert (et["added_h1"], et["added_h2"], et["added_et1"], et["added_et2"]) == (2, 7, 2, 3)


def test_extra_time_minutes_run_to_120():
    pm = parse_match(cached(4723905), 42, "2024/2025", use_fotmob_minutes=False)  # PSV 3-1 Juventus aet
    assert pm.match["decided_by"] == "extra_time"
    minutes = [r["minutes"] for r in pm.player_matches if r["minutes"] is not None]
    assert max(minutes) == 120 and min(minutes) >= 0


def test_own_goal_belongs_to_the_scorers_team_not_the_beneficiary():
    pm = parse_match(cached(2252492), 47, "2016/2017")  # Bournemouth 1-3 Chelsea, Adam Smith o.g.
    smith = player(pm, "Adam Smith")
    assert (smith["own_goals"], smith["goals"]) == (1, 0)
    assert pm.teams[smith["team_id"]]["name"] == "AFC Bournemouth"
    og = next(e for e in pm.events if e["type"] == "own_goal")
    assert og["team_id"] == smith["team_id"] and og["related_id"] is None


def test_straight_red_ends_derived_minutes():
    pm = parse_match(cached(2252498), 47, "2016/2017", use_fotmob_minutes=False)  # Larsson sent off 43'
    larsson = player(pm, "Sebastian Larsson")
    assert larsson["red_cards"] == 1 and larsson["started"] is True and larsson["minutes"] == 43


def test_second_yellow_counts_as_one_yellow_and_one_red():
    pm = parse_match(cached(4506890), 87, "2024/2025")  # Casado 75' yellow, 82' second yellow
    casado = player(pm, "Marc Casado")
    assert (casado["yellow_cards"], casado["red_cards"]) == (1, 1)
    assert [e["type"] for e in pm.events if e["player_id"] == casado["player_id"]] == ["yellow", "second_yellow"]


def test_penalty_goal_and_assist():
    pm = parse_match(cached(2252178), 47, "2016/2017")  # Hull 2-1 Leicester
    assert player(pm, "Riyad Mahrez")["penalty_goals"] == 1
    assert player(pm, "Abel Hernández")["assists"] == 1


@pytest.mark.parametrize("match_id", [2252178, 2252492, 2252498, 4506890, 4723905, 4737562])
def test_full_matches_add_up(match_id):
    pm = parse_match(cached(match_id), 0, "x")
    m = pm.match
    assert m["detail_level"] == "full"
    assert sum(r["goals"] + r["own_goals"] for r in pm.player_matches) == m["home_score"] + m["away_score"]
    assert sum(r["started"] is True for r in pm.player_matches) == 22


@pytest.mark.parametrize("match_id", [2252178, 2252498, 4506890, 4723905])
def test_derived_minutes_agree_with_fotmob(match_id):
    data = cached(match_id)
    real = {r["player_id"]: r["minutes"] for r in parse_match(data, 0, "x").player_matches
            if r["minutes_source"] == "fotmob"}
    derived = {r["player_id"]: r["minutes"] for r in parse_match(data, 0, "x", use_fotmob_minutes=False).player_matches}
    assert real
    assert all(abs(derived[p] - mins) <= 1 for p, mins in real.items())


def test_old_cup_match_without_lineups():
    pm = parse_match(cached(2396457), 138, "2016/2017")  # Cultural Leonesa 1-7 Real Madrid, no lineups
    assert pm.match["detail_level"] == "events"
    assert player(pm, "Marco Asensio")["goals"] == 2
    assert all(r["started"] is None and r["minutes"] is None for r in pm.player_matches)


# ---- synthetic payloads -----------------------------------------------------------

def payload(*, events=(), home_starters=11, away_starters=11, subs=None, score=(0, 0), status=None) -> dict:
    """Minimal matchDetails: home team 1 (players 100..), away team 2 (players 200..)."""
    def side(base, n, extra):
        return {"starters": [{"id": base + i, "name": f"P{base + i}", "performance": {}} for i in range(n)],
                "subs": extra or [], "coach": {"id": base * 10, "name": f"Coach {base}"}}
    subs = subs or {}
    return {
        "general": {"matchId": "999", "finished": True, "matchRound": "1"},
        "header": {"status": status or {"finished": True, "utcTime": "2020-01-01T15:00:00Z",
                                        "reason": {"shortKey": "fulltime_short"}},
                   "teams": [{"id": 1, "name": "Home FC", "score": score[0]},
                             {"id": 2, "name": "Away FC", "score": score[1]}]},
        "content": {"lineup": {"homeTeam": side(100, home_starters, subs.get("home")),
                               "awayTeam": side(200, away_starters, subs.get("away"))},
                    "matchFacts": {"events": {"events": list(events)}}},
    }


def test_sub_direction_is_taken_from_who_is_on_the_pitch_not_list_order():
    bench = [{"id": 150, "name": "Bench Guy", "performance": {"substitutionEvents": [{"time": 60, "type": "subIn"}]}}]
    # swap listed as [out, in] here: the parser must still see that 101 left and 150 came on
    ev = {"type": "Substitution", "time": 60, "isHome": True, "swap": [{"id": "101"}, {"id": "150"}]}
    pm = parse_match(payload(events=[ev], subs={"home": bench}), 47, "x")
    sub = next(e for e in pm.events if e["type"] == "sub")
    assert (sub["player_id"], sub["related_id"]) == (150, 101)
    assert player(pm, "Bench Guy")["minutes"] == 30


def test_unused_sub_gets_zero_minutes():
    bench = [{"id": 151, "name": "Unused", "performance": {}}]
    pm = parse_match(payload(subs={"home": bench}), 47, "x")
    assert player(pm, "Unused")["minutes"] == 0 and player(pm, "Unused")["started"] is False


def test_assist_given_only_as_a_name_is_matched_ignoring_accents():
    starters_named = payload(score=(1, 0))
    starters_named["content"]["lineup"]["homeTeam"]["starters"][3]["name"] = "José Gómez"
    goal = {"type": "Goal", "time": 10, "isHome": True, "playerId": 100, "assistInput": "Jose Gomez"}
    starters_named["content"]["matchFacts"]["events"]["events"] = [goal]
    pm = parse_match(starters_named, 47, "x")
    assert player(pm, "José Gómez")["assists"] == 1
    assert pm.match["detail_level"] == "full"


def test_goal_events_that_dont_add_up_mark_the_match_score_only():
    pm = parse_match(payload(score=(2, 0), events=[{"type": "Goal", "time": 5, "isHome": True, "playerId": 100}]), 47, "x")
    assert pm.match["detail_level"] == "score"


def test_booked_bench_staff_get_no_player_row():
    card = {"type": "Card", "time": 70, "isHome": True, "playerId": 9999, "card": "Red"}
    pm = parse_match(payload(events=[card]), 47, "x")
    assert all(r["player_id"] != 9999 for r in pm.player_matches)
    assert any(e["player_id"] == 9999 and e["type"] == "red" for e in pm.events)


def test_cancelled_match_is_skipped():
    with pytest.raises(SkipMatch):
        parse_match(payload(status={"cancelled": True, "finished": False}), 47, "x")
