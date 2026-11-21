// ---------------------------------------------------------------------------
// Scenario definitions: data, not code. The engine turns one into SQL.
// ---------------------------------------------------------------------------

export type Scope = "player" | "club" | "manager" | "league";

/** Which table each row comes from: one club in one match, or one player in one match. */
export type Subject = "team" | "player";

/**
 * single: one match meets the condition ("scored 3+")
 * run:    the condition holds N matches in a row ("won 5 in a row")
 * window: a total over N matches reaches a threshold ("10 goals in 5 games")
 */
export type Shape = "single" | "run" | "window";

/** Level of match detail a scenario needs; matches with less are left out. */
export type Needs = "results" | "goals" | "lineups";

/** A literal, or a reference to one of the scenario's inputs. */
export type Value = number | boolean | string | { input: string };

export type Op = ">=" | "<=" | "=" | ">" | "<" | "!=";

export type Cond =
  | { field: string; op: Op; value: Value }
  | { all: Cond[] }
  | { any: Cond[] }
  | { not: Cond };

export type EntityKind = "player" | "club" | "coach" | "competition";

export type Input =
  | { kind: "number"; label: string; min: number; max: number; default: number }
  | { kind: EntityKind; label: string };

export type PartitionColumn = "player_id" | "team_id" | "coach_id";

export interface Scenario {
  id: string;
  scope: Scope;
  category: string;
  /** Question template; {name} is replaced with the input's value or entity name. */
  title: string;
  subject: Subject;
  /** The entity input that restricts rows, and the column it matches. */
  who: { input: string; column: PartitionColumn | "competition_id" };
  /** For run/window: whose sequence of matches is followed. Defaults to the subject's own id. */
  partitionBy?: PartitionColumn;
  shape: Shape;
  /**
   * Player runs only. Which matches make up the player's sequence:
   *   appearances (default): games they played in ("scored in 5 in a row")
   *   club: every match of the club they were at, so a game missed through injury or
   *         dropping breaks the run ("started 10 in a row")
   */
  sequence?: "appearances" | "club";
  /** single/run: condition for one row. window: optional row filter. */
  condition?: Cond;
  run?: { length: Value };
  window?: { size: Value; field: string; atLeast: Value };
  inputs: Record<string, Input>;
  /** Number input lowered by one to produce "close results". */
  relax?: string;
  needs: Needs;
}

// ---------------------------------------------------------------------------
// Asking a question
// ---------------------------------------------------------------------------

export type CompetitionFilter = "all" | "league" | "cup" | "uefa" | number;

export interface Filters {
  competition?: CompetitionFilter;
  venue?: "any" | "home" | "away";
  opponentId?: number;
  /** Answer as if today were this date (also used by tests so new data doesn't change answers). */
  asOf?: Date;
}

export interface Ask {
  scenarioId: string;
  inputs: Record<string, number>;
  filters?: Filters;
}

// ---------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------

export interface MatchSummary {
  id: number;
  kickoff: string;
  competition: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  decidedBy: string;
  homePens: number | null;
  awayPens: number | null;
  /** Result for the occurrence's club (a player's club, a manager's club) on the day. */
  result?: "W" | "D" | "L";
}

export interface Occurrence {
  entity: { id: number; name: string };
  start: string;
  end: string;
  /** run: matches in the run; window: matches in the window; single: 1 */
  length: number;
  /** single: the measured number (e.g. goals) when the condition has one; window: the total */
  value?: number;
  ongoing: boolean;
  matches: MatchSummary[];
  /** run: the next game in the sequence, the one that broke the run (null if ongoing or data ends). */
  endedBy: MatchSummary | null;
}

export interface Answer {
  scenarioId: string;
  question: string;
  status: "found" | "ongoing" | "none";
  latest: Occurrence | null;
  previous: Occurrence | null;
  /** Days between the previous occurrence's end and the latest one's end. */
  gapDays: number | null;
  /** A few more recent occurrences after latest and previous. */
  earlier: Occurrence[];
  /** run scenarios: the longest run in our data under the same filters. */
  longest: Occurrence | null;
  /** Same question with the relax input lowered by one. */
  close: { question: string; latest: Occurrence | null } | null;
  /** Earliest match the answer could have used, e.g. "Aug 2016". */
  coverageFrom: string | null;
  dataNote: string | null;
}
