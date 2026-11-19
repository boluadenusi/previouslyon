// The only columns a scenario can reference. Conditions are built from these,
// never from free text, so no user input ever becomes SQL.
// `r` is the subject row (team_matches or player_matches); `tm` is the player's
// team row in that match (player subject only).

import type { Subject } from "./types.ts";

export type FieldType = "number" | "boolean" | "result";

export interface Field {
  sql: string;
  type: FieldType;
  label: string;
}

export const TEAM_FIELDS: Record<string, Field> = {
  result: { sql: "r.result", type: "result", label: "result" },
  goals_for: { sql: "r.goals_for", type: "number", label: "goals scored" },
  goals_against: { sql: "r.goals_against", type: "number", label: "goals conceded" },
  margin: { sql: "(r.goals_for - r.goals_against)", type: "number", label: "winning margin" },
  losing_margin: { sql: "(r.goals_against - r.goals_for)", type: "number", label: "losing margin" },
  total_goals: { sql: "(r.goals_for + r.goals_against)", type: "number", label: "total goals" },
  is_home: { sql: "r.is_home", type: "boolean", label: "at home" },
  shootout_won: { sql: "coalesce(r.shootout_won, false)", type: "boolean", label: "won on penalties" },
  // Cards come from the timeline but only count players: a card shown to a manager or
  // other bench staff has no player row for that match (the loader drops those).
  red_cards: { sql: cards("e.team_id = r.team_id AND e.type IN ('red', 'second_yellow')"), type: "number", label: "red cards" },
  yellow_cards: { sql: cards("e.team_id = r.team_id AND e.type = 'yellow'"), type: "number", label: "yellow cards" },
  match_red_cards: { sql: cards("e.type IN ('red', 'second_yellow')"), type: "number", label: "red cards in the match" },
};

function cards(cond: string): string {
  return `(SELECT count(*) FROM match_events e
           JOIN player_matches x ON x.match_id = e.match_id AND x.player_id = e.player_id
           WHERE e.match_id = r.match_id AND ${cond})`;
}

export const PLAYER_FIELDS: Record<string, Field> = {
  goals: { sql: "r.goals", type: "number", label: "goals" },
  assists: { sql: "r.assists", type: "number", label: "assists" },
  contributions: { sql: "(r.goals + r.assists)", type: "number", label: "goals + assists" },
  penalty_goals: { sql: "r.penalty_goals", type: "number", label: "penalty goals" },
  headed_goals: { sql: "r.headed_goals", type: "number", label: "headed goals" },
  free_kick_goals: { sql: "r.free_kick_goals", type: "number", label: "free-kick goals" },
  own_goals: { sql: "r.own_goals", type: "number", label: "own goals" },
  yellow_cards: { sql: "r.yellow_cards", type: "number", label: "yellow cards" },
  red_cards: { sql: "r.red_cards", type: "number", label: "red cards" },
  penalties_missed: { sql: "r.penalties_missed", type: "number", label: "penalties missed" },
  minutes: { sql: "coalesce(r.minutes, 0)", type: "number", label: "minutes" },
  // NULL-safe so a match the player missed entirely (no row) reads as "didn't start / didn't play"
  started: { sql: "coalesce(r.started, false)", type: "boolean", label: "started" },
  appeared: { sql: "(coalesce(r.minutes, 0) > 0)", type: "boolean", label: "played" },
  played_full_match: {
    sql: "(r.minutes IS NOT NULL AND r.minutes >= CASE WHEN m.decided_by IN ('extra_time', 'penalties') THEN 120 ELSE 90 END)",
    type: "boolean", label: "played every minute",
  },
  team_result: { sql: "tm.result", type: "result", label: "team result" },
  team_goals_for: { sql: "tm.goals_for", type: "number", label: "team goals" },
};

export function fieldsFor(subject: Subject): Record<string, Field> {
  return subject === "team" ? TEAM_FIELDS : PLAYER_FIELDS;
}
