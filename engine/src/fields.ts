// The only columns a scenario can reference. Conditions are built from these,
// never from free text, so no user input ever becomes SQL.
// `r` is the subject row (team_matches or player_matches); `tm` is the player's
// team row in that match (player subject only).

import type { Subject } from "./types.ts";

/** id: compared with an entity input ("opponent_id = {opponent}"). */
export type FieldType = "number" | "boolean" | "result" | "id";

export interface Field {
  sql: string;
  type: FieldType;
  label: string;
}

const GOAL_TYPES = "('goal', 'penalty_goal', 'own_goal')";
/** The match's goals in order, with the running goal difference d from r's side. Own goals carry the conceding team's id. */
const goalDiffs = `SELECT e.seq, e.minute,
    sum(CASE WHEN (e.type <> 'own_goal') = (e.team_id = r.team_id) THEN 1 ELSE -1 END) OVER (ORDER BY e.seq) AS d
  FROM match_events e WHERE e.match_id = r.match_id AND e.type IN ${GOAL_TYPES}`;
const timelineComplete = `((SELECT count(*) FROM match_events e WHERE e.match_id = r.match_id AND e.type IN ${GOAL_TYPES})
  = r.goals_for + r.goals_against)`;
/** The league table for r's competition and season, from games before r's kickoff. Driven by the (competition, season) index. */
const tableBefore = `SELECT x.team_id, count(*) AS n, sum(x.goals_for - x.goals_against) AS gd, sum(x.goals_for) AS gf,
    sum(CASE x.result WHEN 'W' THEN 3 WHEN 'D' THEN 1 ELSE 0 END) AS pts
  FROM matches mx JOIN team_matches x ON x.match_id = mx.id
  WHERE mx.competition_id = r.competition_id AND mx.season = (SELECT season FROM matches WHERE id = r.match_id)
    AND mx.kickoff < r.kickoff
  GROUP BY x.team_id`;

export const TEAM_FIELDS: Record<string, Field> = {
  result: { sql: "r.result", type: "result", label: "result" },
  goals_for: { sql: "r.goals_for", type: "number", label: "goals scored" },
  goals_against: { sql: "r.goals_against", type: "number", label: "goals conceded" },
  margin: { sql: "(r.goals_for - r.goals_against)", type: "number", label: "winning margin" },
  losing_margin: { sql: "(r.goals_against - r.goals_for)", type: "number", label: "losing margin" },
  total_goals: { sql: "(r.goals_for + r.goals_against)", type: "number", label: "total goals" },
  is_home: { sql: "r.is_home", type: "boolean", label: "at home" },
  shootout_won: { sql: "coalesce(r.shootout_won, false)", type: "boolean", label: "won on penalties" },
  shootout_lost: { sql: "(r.shootout_won IS false)", type: "boolean", label: "lost on penalties" },
  opponent_id: { sql: "r.opponent_id", type: "id", label: "opponent" },
  // From the goal timeline; false when the timeline doesn't add up to the score (a goal with no scorer, an awarded game).
  trailed: { sql: `(${timelineComplete} AND (SELECT min(d) FROM (${goalDiffs}) x) < 0)`, type: "boolean", label: "was behind" },
  led: { sql: `(${timelineComplete} AND (SELECT max(d) FROM (${goalDiffs}) x) > 0)`, type: "boolean", label: "was ahead" },
  // the winner: the last goal that took them from level to ahead
  late_winner: {
    sql: `(r.result = 'W' AND ${timelineComplete} AND (SELECT y.minute FROM
            (SELECT x.seq, x.minute, x.d, lag(x.d, 1, 0::bigint) OVER (ORDER BY x.seq) AS before FROM (${goalDiffs}) x) y
            WHERE y.before = 0 AND y.d = 1 ORDER BY y.seq DESC LIMIT 1) >= 90)`,
    type: "boolean", label: "won with a 90th-minute winner",
  },
  // top of the league table before kickoff (3 points a win; then goal difference, goals scored), from the 6th game on
  was_league_leader: {
    sql: `((SELECT kind FROM competitions WHERE id = r.competition_id) = 'league'
           AND (SELECT t.team_id FROM (${tableBefore}) t ORDER BY t.pts DESC, t.gd DESC, t.gf DESC LIMIT 1) = r.team_id
           AND (SELECT t.n FROM (${tableBefore}) t WHERE t.team_id = r.team_id) >= 5)`,
    type: "boolean", label: "top of the table",
  },
  // Players only (a card shown to bench staff has no player row); counted by the loader's derive step.
  red_cards: { sql: "r.red_cards", type: "number", label: "red cards" },
  yellow_cards: { sql: "r.yellow_cards", type: "number", label: "yellow cards" },
  match_red_cards: { sql: "(SELECT sum(x.red_cards) FROM team_matches x WHERE x.match_id = r.match_id)", type: "number", label: "red cards in the match" },
};


/**
 * Each event's time in minutes of play: its minute, plus its stoppage minutes, plus the stoppage time of
 * every earlier period (45+4' is 49; a 54' goal after 4 added first-half minutes is 58). A period's stoppage
 * time is the larger of the board (matches.added_*, NULL when FotMob didn't report it) and the latest
 * stoppage minute of any event in it: play can run past the board, and the board can be missing.
 */
const playTime = `SELECT e.seq, e.type, e.player_id, e.minute + coalesce(e.added_minute, 0)
    + CASE WHEN e.minute <= 45 THEN 0 WHEN e.minute <= 90 THEN s.h1
           WHEN e.minute <= 105 THEN s.h1 + s.h2 ELSE s.h1 + s.h2 + s.e1 END AS t
  FROM match_events e,
       (SELECT greatest(mb.added_h1, max(x.added_minute) FILTER (WHERE x.minute = 45), 0) AS h1,
               greatest(mb.added_h2, max(x.added_minute) FILTER (WHERE x.minute = 90), 0) AS h2,
               greatest(mb.added_et1, max(x.added_minute) FILTER (WHERE x.minute = 105), 0) AS e1
        FROM matches mb LEFT JOIN match_events x ON x.match_id = mb.id
        WHERE mb.id = r.match_id GROUP BY mb.id) s
  WHERE e.match_id = r.match_id`;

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
  // fewest minutes of play between a goal and the one two goals later: a hat-trick inside N minutes
  hat_trick_minutes: {
    sql: `(SELECT min(y.t - y.two_before) FROM (SELECT g.t, lag(g.t, 2) OVER (ORDER BY g.seq) AS two_before
           FROM (${playTime}) g WHERE g.player_id = r.player_id AND g.type IN ('goal', 'penalty_goal')) y)`,
    type: "number", label: "minutes for a hat-trick",
  },
  vs_former_club: {
    sql: `EXISTS (SELECT 1 FROM player_matches pp WHERE pp.player_id = r.player_id AND pp.team_id = tm.opponent_id
           AND pp.kickoff < r.kickoff AND (pp.minutes > 0 OR pp.minutes IS NULL))`,
    type: "boolean", label: "against a former club",
  },
  team_goals_for: { sql: "tm.goals_for", type: "number", label: "team goals" },
};

export function fieldsFor(subject: Subject): Record<string, Field> {
  return subject === "team" ? TEAM_FIELDS : PLAYER_FIELDS;
}
