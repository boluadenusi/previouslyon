import type { Scenario } from "../types.ts";

const competition = { kind: "competition", label: "competition" } as const;
const who = { input: "competition", column: "competition_id" } as const;

// League scope: any club or player in that competition.
export const LEAGUE: Scenario[] = [
  {
    id: "league_won_by_n",
    scope: "league", category: "results", subject: "team", who, shape: "single",
    title: "Last time a team won by {n}+ goals in the {competition}",
    condition: { field: "margin", op: ">=", value: { input: "n" } },
    inputs: { competition, n: { kind: "number", label: "goal margin", min: 1, max: 12, default: 6 } },
    relax: "n", needs: "results",
  },
  {
    id: "league_total_goals_n",
    scope: "league", category: "goals", subject: "team", who, shape: "single",
    title: "Last time a {competition} game had {n}+ goals",
    condition: { all: [{ field: "total_goals", op: ">=", value: { input: "n" } }, { field: "is_home", op: "=", value: true }] },
    inputs: { competition, n: { kind: "number", label: "goals", min: 2, max: 15, default: 8 } },
    relax: "n", needs: "results",
  },
  {
    id: "league_player_scored_n",
    scope: "league", category: "goals", subject: "player", who, shape: "single",
    title: "Last time a player scored {n}+ goals in a {competition} game",
    condition: { field: "goals", op: ">=", value: { input: "n" } },
    inputs: { competition, n: { kind: "number", label: "goals", min: 2, max: 7, default: 4 } },
    relax: "n", needs: "goals",
  },
  {
    id: "league_red_cards_n",
    scope: "league", category: "discipline", subject: "team", who, shape: "single",
    title: "Last time a {competition} game had {n}+ red cards",
    // one row per match: count from the home side's row
    condition: { all: [{ field: "match_red_cards", op: ">=", value: { input: "n" } }, { field: "is_home", op: "=", value: true }] },
    inputs: { competition, n: { kind: "number", label: "red cards", min: 1, max: 8, default: 3 } },
    relax: "n", needs: "goals",
  },
  {
    id: "league_team_won_run",
    scope: "league", category: "results", subject: "team", who, shape: "run",
    title: "Last time a {competition} team won {n} games in a row",
    condition: { field: "result", op: "=", value: "W" },
    run: { length: { input: "n" } },
    inputs: { competition, n: { kind: "number", label: "games", min: 2, max: 40, default: 10 } },
    relax: "n", needs: "results",
  },
  {
    id: "league_team_lost_run",
    scope: "league", category: "losses", subject: "team", who, shape: "run",
    title: "Last time a {competition} team lost {n} games in a row",
    condition: { field: "result", op: "=", value: "L" },
    run: { length: { input: "n" } },
    inputs: { competition, n: { kind: "number", label: "games", min: 2, max: 30, default: 8 } },
    relax: "n", needs: "results",
  },
  {
    id: "league_team_unbeaten_run",
    scope: "league", category: "results", subject: "team", who, shape: "run",
    title: "Last time a {competition} team went {n} games unbeaten",
    condition: { field: "result", op: "!=", value: "L" },
    run: { length: { input: "n" } },
    inputs: { competition, n: { kind: "number", label: "games", min: 2, max: 60, default: 25 } },
    relax: "n", needs: "results",
  },
  {
    id: "league_goalless",
    scope: "league", category: "results", subject: "team", who, shape: "single",
    title: "Last time a {competition} game ended 0–0",
    // one row per match: the home side's
    condition: { all: [{ field: "total_goals", op: "=", value: 0 }, { field: "is_home", op: "=", value: true }] },
    inputs: { competition }, needs: "results",
  },
  {
    id: "league_shootout",
    scope: "league", category: "results", subject: "team", who, shape: "single",
    title: "Last time a {competition} game went to penalties",
    // one row per match: the shootout winner's
    condition: { field: "shootout_won", op: "=", value: true },
    inputs: { competition }, needs: "results",
  },
  {
    id: "league_leader_lost",
    scope: "league", category: "losses", subject: "team", who, shape: "single",
    title: "Last time the {competition} leader lost",
    condition: { all: [{ field: "result", op: "=", value: "L" }, { field: "was_league_leader", op: "=", value: true }] },
    inputs: { competition }, needs: "results",
  },
];
