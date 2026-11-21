import type { Scenario } from "../types.ts";

const coach = { kind: "coach", label: "manager" } as const;
const who = { input: "coach", column: "coach_id" } as const;

// Manager runs follow the manager across clubs: moving job doesn't break a run, a non-win does.
export const MANAGER: Scenario[] = [
  {
    id: "manager_won_run",
    scope: "manager", category: "results", subject: "team", who, partitionBy: "coach_id", shape: "run",
    title: "Last time {coach}'s team won {n} games in a row",
    condition: { field: "result", op: "=", value: "W" },
    run: { length: { input: "n" } },
    inputs: { coach, n: { kind: "number", label: "games", min: 2, max: 30, default: 5 } },
    relax: "n", needs: "results",
  },
  {
    id: "manager_lost_run",
    scope: "manager", category: "losses", subject: "team", who, partitionBy: "coach_id", shape: "run",
    title: "Last time {coach}'s team lost {n} games in a row",
    condition: { field: "result", op: "=", value: "L" },
    run: { length: { input: "n" } },
    inputs: { coach, n: { kind: "number", label: "games", min: 2, max: 15, default: 3 } },
    relax: "n", needs: "results",
  },
  {
    id: "manager_unbeaten_run",
    scope: "manager", category: "results", subject: "team", who, partitionBy: "coach_id", shape: "run",
    title: "Last time {coach}'s team went {n} games unbeaten",
    condition: { field: "result", op: "!=", value: "L" },
    run: { length: { input: "n" } },
    inputs: { coach, n: { kind: "number", label: "games", min: 2, max: 60, default: 10 } },
    relax: "n", needs: "results",
  },
  {
    id: "manager_scored_n",
    scope: "manager", category: "goals", subject: "team", who, partitionBy: "coach_id", shape: "single",
    title: "Last time {coach}'s team scored {n}+ goals in a game",
    condition: { field: "goals_for", op: ">=", value: { input: "n" } },
    inputs: { coach, n: { kind: "number", label: "goals", min: 1, max: 12, default: 5 } },
    relax: "n", needs: "results",
  },
  {
    id: "manager_lost_by_n",
    scope: "manager", category: "losses", subject: "team", who, partitionBy: "coach_id", shape: "single",
    title: "Last time {coach}'s team lost by {n}+ goals",
    condition: { field: "losing_margin", op: ">=", value: { input: "n" } },
    inputs: { coach, n: { kind: "number", label: "goal margin", min: 1, max: 12, default: 3 } },
    relax: "n", needs: "results",
  },
  {
    id: "manager_winless_run",
    scope: "manager", category: "losses", subject: "team", who, partitionBy: "coach_id", shape: "run",
    title: "Last time {coach}'s team went {n} games without a win",
    condition: { field: "result", op: "!=", value: "W" },
    run: { length: { input: "n" } },
    inputs: { coach, n: { kind: "number", label: "games", min: 2, max: 30, default: 5 } },
    relax: "n", needs: "results",
  },
  {
    id: "manager_clean_sheet_run",
    scope: "manager", category: "defence", subject: "team", who, partitionBy: "coach_id", shape: "run",
    title: "Last time {coach}'s team kept {n} clean sheets in a row",
    condition: { field: "goals_against", op: "=", value: 0 },
    run: { length: { input: "n" } },
    inputs: { coach, n: { kind: "number", label: "games", min: 2, max: 20, default: 5 } },
    relax: "n", needs: "results",
  },
  {
    id: "manager_conceded_n",
    scope: "manager", category: "losses", subject: "team", who, shape: "single",
    title: "Last time {coach}'s team conceded {n}+ goals in a game",
    condition: { field: "goals_against", op: ">=", value: { input: "n" } },
    inputs: { coach, n: { kind: "number", label: "goals", min: 1, max: 12, default: 4 } },
    relax: "n", needs: "results",
  },
  {
    id: "manager_red_card",
    scope: "manager", category: "discipline", subject: "team", who, shape: "single",
    title: "Last time {coach}'s team had a player sent off",
    condition: { field: "red_cards", op: ">=", value: 1 },
    inputs: { coach }, needs: "goals",
  },
];
