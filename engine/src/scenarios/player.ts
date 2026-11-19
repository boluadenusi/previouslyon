import type { Scenario } from "../types.ts";

const player = { kind: "player", label: "player" } as const;
const who = { input: "player", column: "player_id" } as const;

export const PLAYER: Scenario[] = [
  {
    id: "player_scored_n",
    scope: "player", category: "goals", subject: "player", who, shape: "single",
    title: "Last time {player} scored {n}+ goals in a game",
    condition: { field: "goals", op: ">=", value: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "goals", min: 1, max: 7, default: 3 } },
    relax: "n", needs: "goals",
  },
  {
    id: "player_assists_n",
    scope: "player", category: "assists", subject: "player", who, shape: "single",
    title: "Last time {player} made {n}+ assists in a game",
    condition: { field: "assists", op: ">=", value: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "assists", min: 1, max: 6, default: 2 } },
    relax: "n", needs: "goals",
  },
  {
    id: "player_contributions_n",
    scope: "player", category: "goals", subject: "player", who, shape: "single",
    title: "Last time {player} had {n}+ goals and assists combined in a game",
    condition: { field: "contributions", op: ">=", value: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "goals + assists", min: 2, max: 8, default: 4 } },
    relax: "n", needs: "goals",
  },
  {
    id: "player_scored_run",
    scope: "player", category: "goals", subject: "player", who, shape: "run",
    title: "Last time {player} scored in {n} games in a row",
    condition: { field: "goals", op: ">=", value: 1 },
    run: { length: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "games", min: 2, max: 20, default: 5 } },
    relax: "n", needs: "lineups",
  },
  {
    id: "player_assist_run",
    scope: "player", category: "assists", subject: "player", who, shape: "run",
    title: "Last time {player} assisted in {n} games in a row",
    condition: { field: "assists", op: ">=", value: 1 },
    run: { length: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "games", min: 2, max: 15, default: 3 } },
    relax: "n", needs: "lineups",
  },
  {
    id: "player_goals_in_window",
    scope: "player", category: "goals", subject: "player", who, shape: "window",
    title: "Last time {player} scored {g}+ goals in {n} games",
    window: { size: { input: "n" }, field: "goals", atLeast: { input: "g" } },
    inputs: {
      player,
      g: { kind: "number", label: "goals", min: 2, max: 30, default: 8 },
      n: { kind: "number", label: "games", min: 2, max: 20, default: 5 },
    },
    relax: "g", needs: "lineups",
  },
  {
    id: "player_scored_off_bench",
    scope: "player", category: "goals", subject: "player", who, shape: "single",
    title: "Last time {player} scored after coming off the bench",
    condition: { all: [{ field: "started", op: "=", value: false }, { field: "goals", op: ">=", value: 1 }] },
    inputs: { player }, needs: "lineups",
  },

  // ---- appearances ----------------------------------------------------------
  // Runs follow every match of the player's club, so a game missed through injury,
  // suspension or being dropped breaks the run.
  {
    id: "player_started_run",
    scope: "player", category: "appearances", subject: "player", who, shape: "run", sequence: "club",
    title: "Last time {player} started {n} games in a row",
    condition: { field: "started", op: "=", value: true },
    run: { length: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "games", min: 2, max: 80, default: 10 } },
    relax: "n", needs: "lineups",
  },
  {
    id: "player_full_match_run",
    scope: "player", category: "appearances", subject: "player", who, shape: "run", sequence: "club",
    title: "Last time {player} played every minute of {n} games in a row",
    condition: { field: "played_full_match", op: "=", value: true },
    run: { length: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "games", min: 2, max: 80, default: 10 } },
    relax: "n", needs: "lineups",
  },
  {
    id: "player_appeared_run",
    scope: "player", category: "appearances", subject: "player", who, shape: "run", sequence: "club",
    title: "Last time {player} played in {n} games in a row",
    condition: { field: "appeared", op: "=", value: true },
    run: { length: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "games", min: 2, max: 100, default: 15 } },
    relax: "n", needs: "lineups",
  },
  {
    id: "player_not_started_run",
    scope: "player", category: "appearances", subject: "player", who, shape: "run", sequence: "club",
    title: "Last time {player} went {n} games without starting",
    condition: { field: "started", op: "=", value: false },
    run: { length: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "games", min: 2, max: 60, default: 5 } },
    relax: "n", needs: "lineups",
  },
  {
    id: "player_started",
    scope: "player", category: "appearances", subject: "player", who, shape: "single",
    title: "Last time {player} started a game",
    condition: { field: "started", op: "=", value: true },
    inputs: { player }, needs: "lineups",
  },
  {
    id: "player_full_match",
    scope: "player", category: "appearances", subject: "player", who, shape: "single",
    title: "Last time {player} played every minute of a game",
    condition: { field: "played_full_match", op: "=", value: true },
    inputs: { player }, needs: "lineups",
  },

  // ---- discipline -----------------------------------------------------------
  {
    id: "player_red_card",
    scope: "player", category: "discipline", subject: "player", who, shape: "single",
    title: "Last time {player} was sent off",
    condition: { field: "red_cards", op: ">=", value: 1 },
    inputs: { player }, needs: "goals",
  },
  {
    id: "player_booked_run",
    scope: "player", category: "discipline", subject: "player", who, shape: "run",
    title: "Last time {player} was booked in {n} games in a row",
    condition: { any: [{ field: "yellow_cards", op: ">=", value: 1 }, { field: "red_cards", op: ">=", value: 1 }] },
    run: { length: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "games", min: 2, max: 10, default: 3 } },
    relax: "n", needs: "lineups",
  },
  {
    id: "player_card_free_run",
    scope: "player", category: "discipline", subject: "player", who, shape: "run",
    title: "Last time {player} went {n} games without a booking",
    condition: { all: [{ field: "yellow_cards", op: "=", value: 0 }, { field: "red_cards", op: "=", value: 0 }] },
    run: { length: { input: "n" } },
    inputs: { player, n: { kind: "number", label: "games", min: 2, max: 100, default: 20 } },
    relax: "n", needs: "lineups",
  },
];
