// Scenario + inputs + filters -> parameterised SQL. Every user value goes in as a $n
// parameter; the only things spliced into the text come from the field whitelist,
// scenario definitions, or integers already range-checked by resolveInputs.

import { fieldsFor, type Field } from "./fields.ts";
import type { Cond, Filters, PartitionColumn, Scenario, Value } from "./types.ts";

export interface Query {
  text: string;
  values: unknown[];
}

class Params {
  values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
}

/** A run counts as ongoing only if its entity played within this long of the latest match in the data. */
export const ONGOING_WINDOW_DAYS = 45;

export function resolveValue(v: Value, inputs: Record<string, number>): number | boolean | string {
  return typeof v === "object" ? inputs[v.input]! : v;
}

function condSql(c: Cond, fields: Record<string, Field>, inputs: Record<string, number>, p: Params): string {
  if ("all" in c) return `(${c.all.map((x) => condSql(x, fields, inputs, p)).join(" AND ")})`;
  if ("any" in c) return `(${c.any.map((x) => condSql(x, fields, inputs, p)).join(" OR ")})`;
  if ("not" in c) return `(NOT ${condSql(c.not, fields, inputs, p)})`;
  const f = fields[c.field]!;
  const op = c.op === "!=" ? "<>" : c.op;
  const v = resolveValue(c.value, inputs);
  const cast = f.type === "number" ? "::int" : f.type === "boolean" ? "::boolean" : "::text";
  return `(${f.sql} ${op} ${p.add(v)}${cast})`;
}

/** First numeric field in the condition: what an occurrence reports as its value ("4 goals"). */
export function measureField(s: Scenario): Field | null {
  const fields = fieldsFor(s.subject);
  const find = (c: Cond): Field | null => {
    if ("all" in c) return c.all.map(find).find(Boolean) ?? null;
    if ("any" in c) return c.any.map(find).find(Boolean) ?? null;
    if ("not" in c) return null;
    const f = fields[c.field];
    return f?.type === "number" && c.op.startsWith(">") ? f : null;
  };
  return s.condition ? find(s.condition) : null;
}

export function partitionOf(s: Scenario): PartitionColumn {
  return s.partitionBy ?? (s.subject === "team" ? "team_id" : "player_id");
}

// ---------------------------------------------------------------------------
// Filters: the one place competition / venue / opponent / as-of / detail become SQL
// ---------------------------------------------------------------------------

const DETAIL_OK: Record<Scenario["needs"], ((matchAlias: string) => string) | null> = {
  results: null,
  goals: (m) => `${m}.detail_level IN ('full', 'events')`,
  lineups: (m) => `${m}.detail_level = 'full'`,
};

type DetailMode = "ok" | "excluded" | "any";

/** Column expressions the filters apply to, for whichever tables a query joins. */
interface FilterTarget {
  kickoff: string;
  competitionId: string;
  /** competitions.kind */
  kind: string;
  /** boolean expression: the subject's club was at home */
  isHome: string;
  opponentId: string;
  /** matches table alias, for detail_level */
  match: string;
}

/** The club-match row `t` joined to matches `m` and competitions `c`. */
const clubRow = (t: string, m: string, c: string): FilterTarget => ({
  kickoff: `${t}.kickoff`, competitionId: `${t}.competition_id`, kind: `${c}.kind`,
  isHome: `${t}.is_home`, opponentId: `${t}.opponent_id`, match: m,
});

function filterClauses(s: Scenario, f: Filters, p: Params, t: FilterTarget, detail: DetailMode): string[] {
  const w: string[] = [];
  const comp = f.competition ?? "all";
  if (typeof comp === "number") w.push(`${t.competitionId} = ${p.add(comp)}`);
  else if (comp !== "all") w.push(`${t.kind} = ${p.add(comp)}`);
  if (f.venue && f.venue !== "any") w.push(`${t.isHome} = ${p.add(f.venue === "home")}`);
  if (f.opponentId !== undefined) w.push(`${t.opponentId} = ${p.add(f.opponentId)}`);
  if (f.asOf) w.push(`${t.kickoff} < ${p.add(f.asOf.toISOString())}`);
  const ok = DETAIL_OK[s.needs]?.(t.match);
  if (detail === "ok" && ok) w.push(ok);
  if (detail === "excluded") w.push(ok ? `NOT (${ok})` : "false");
  return w;
}

/** FROM + WHERE over the scenario's own rows (team_matches or player_matches as `r`). */
function fromWhere(s: Scenario, inputs: Record<string, number>, f: Filters, p: Params,
                   o: { detail: DetailMode; appearancesOnly: boolean }): string {
  const player = s.subject === "player";
  let sql = `FROM ${player ? "player_matches" : "team_matches"} r
             JOIN matches m ON m.id = r.match_id JOIN competitions c ON c.id = r.competition_id`;
  if (player) sql += ` LEFT JOIN team_matches tm ON tm.match_id = r.match_id AND tm.team_id = r.team_id`;
  const target: FilterTarget = player
    ? { kickoff: "r.kickoff", competitionId: "r.competition_id", kind: "c.kind",
        isHome: "(m.home_team_id = r.team_id)", opponentId: "tm.opponent_id", match: "m" }
    : clubRow("r", "m", "c");
  const where = [`r.${s.who.column} = ${p.add(inputs[s.who.input])}`, ...filterClauses(s, f, p, target, o.detail)];
  if (o.appearancesOnly) where.push("(r.minutes > 0 OR r.minutes IS NULL)");
  if (partitionOf(s) === "coach_id") where.push("r.coach_id IS NOT NULL");
  return `${sql} WHERE ${where.join(" AND ")}`;
}

/** The player's stints: each club, from their first to their last matchday squad there. */
function stintsSql(pid: string, f: Filters, p: Params): string {
  const asOf = f.asOf ? ` AND kickoff < ${p.add(f.asOf.toISOString())}` : "";
  return `SELECT team_id, min(kickoff) AS a, max(kickoff) AS b FROM player_matches
          WHERE player_id = ${pid}${asOf} GROUP BY team_id`;
}

/**
 * Player run over every match of the clubs they were at ("started 10 in a row").
 * Games missed through injury or being dropped count (and break a run); games after
 * they left don't. at_club_latest = this is the club's most recent match under the filters.
 * Rows: tm = the club's match row, r = the player's row (NULL when absent).
 */
function clubSequenceFromWhere(s: Scenario, inputs: Record<string, number>, f: Filters, p: Params): string {
  const pid = p.add(inputs[s.who.input]);
  // driven from the player's few clubs so it uses the (team_id, kickoff) index
  const clubLast = `SELECT x.team_id, max(x.kickoff) AS last
                    FROM (SELECT DISTINCT team_id FROM player_matches WHERE player_id = ${pid}) pt
                    JOIN team_matches x ON x.team_id = pt.team_id
                    JOIN matches m2 ON m2.id = x.match_id JOIN competitions c2 ON c2.id = x.competition_id
                    WHERE ${["true", ...filterClauses(s, f, p, clubRow("x", "m2", "c2"), "ok")].join(" AND ")}
                    GROUP BY x.team_id`;
  return `FROM team_matches tm
          JOIN (${stintsSql(pid, f, p)}) st ON st.team_id = tm.team_id AND tm.kickoff BETWEEN st.a AND st.b
          JOIN (${clubLast}) cl ON cl.team_id = tm.team_id
          JOIN matches m ON m.id = tm.match_id JOIN competitions c ON c.id = tm.competition_id
          LEFT JOIN player_matches r ON r.match_id = tm.match_id AND r.player_id = ${pid}
          WHERE ${["true", ...filterClauses(s, f, p, clubRow("tm", "m", "c"), "ok")].join(" AND ")}`;
}

/** Latest match anywhere in the data, as of the filter date. */
function dataLatestSql(f: Filters, p: Params): string {
  return `(SELECT max(kickoff) FROM matches${f.asOf ? ` WHERE kickoff < ${p.add(f.asOf.toISOString())}` : ""})`;
}

function intInput(v: Value, inputs: Record<string, number>): number {
  const n = Number(resolveValue(v, inputs));
  if (!Number.isInteger(n) || n < 1 || n > 100) throw new Error(`bad integer ${n}`);
  return n;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** Main query. Rows: entity_id, length, start, end, ongoing, match_ids, value */
export function buildQuery(s: Scenario, inputs: Record<string, number>, f: Filters, limit: number): Query {
  const p = new Params();
  const fields = fieldsFor(s.subject);
  const part = partitionOf(s);
  const seqOrder = "ORDER BY kickoff, match_id";

  if (s.shape === "single") {
    const measure = measureField(s);
    const from = fromWhere(s, inputs, f, p, { detail: "ok", appearancesOnly: false });
    const cond = condSql(s.condition!, fields, inputs, p);
    return {
      text: `SELECT r.${part} AS entity_id, 1 AS length, r.kickoff AS start, r.kickoff AS "end", false AS ongoing,
                    ARRAY[r.match_id] AS match_ids, ${measure ? measure.sql : "NULL"}::int AS value
             ${from} AND ${cond}
             ORDER BY r.kickoff DESC, r.match_id DESC LIMIT ${p.add(limit)}`,
      values: p.values,
    };
  }

  if (s.shape === "run") {
    const clubSeq = s.sequence === "club";
    const from = clubSeq
      ? clubSequenceFromWhere(s, inputs, f, p)
      : fromWhere(s, inputs, f, p, { detail: "ok", appearancesOnly: s.subject === "player" });
    const cond = condSql(s.condition!, fields, inputs, p);
    const len = p.add(intInput(s.run!.length, inputs));
    const cols = clubSeq
      ? `tm.match_id, tm.kickoff, ${p.add(inputs[s.who.input])}::int AS entity_id, (tm.kickoff = cl.last) AS at_club_latest`
      : `r.match_id, r.kickoff, r.${part} AS entity_id, true AS at_club_latest`;
    // Ongoing = the run reaches the entity's last match AND that match is recent. Without the
    // second part a relegated club or departed player would be "on a run" forever.
    const recent = `${dataLatestSql(f, p)} - interval '${ONGOING_WINDOW_DAYS} days'`;
    return {
      text: `WITH base AS (
               SELECT ${cols}, coalesce(${cond}, false) AS ok ${from}
             ), seq AS (
               SELECT *, row_number() OVER (PARTITION BY entity_id ${seqOrder}) AS rn,
                         count(*) OVER (PARTITION BY entity_id) AS total,
                         max(kickoff) OVER (PARTITION BY entity_id) AS entity_last
               FROM base
             ), isl AS (
               SELECT *, rn - row_number() OVER (PARTITION BY entity_id ${seqOrder}) AS grp FROM seq WHERE ok
             )
             SELECT entity_id, count(*)::int AS length, min(kickoff) AS start, max(kickoff) AS "end",
                    (bool_or(rn = total AND at_club_latest) AND max(entity_last) >= ${recent}) AS ongoing,
                    array_agg(match_id ${seqOrder}) AS match_ids, NULL::int AS value
             FROM isl GROUP BY entity_id, grp HAVING count(*) >= ${len}::int
             ORDER BY max(kickoff) DESC LIMIT ${p.add(limit)}`,
      values: p.values,
    };
  }

  // window
  const w = s.window!;
  const size = intInput(w.size, inputs);
  const from = fromWhere(s, inputs, f, p, { detail: "ok", appearancesOnly: s.subject === "player" });
  const extra = s.condition ? ` AND ${condSql(s.condition, fields, inputs, p)}` : "";
  const atLeast = p.add(intInput(w.atLeast, inputs));
  return {
    text: `WITH base AS (
             SELECT r.match_id, r.kickoff, r.${part} AS entity_id, ${fields[w.field]!.sql} AS v ${from}${extra}
           ), win AS (
             SELECT *, sum(v) OVER w AS total_v, count(*) OVER w AS n, array_agg(match_id) OVER w AS match_ids,
                       first_value(kickoff) OVER w AS start
             FROM base WINDOW w AS (PARTITION BY entity_id ${seqOrder} ROWS BETWEEN ${size - 1} PRECEDING AND CURRENT ROW)
           )
           SELECT entity_id, n::int AS length, start, kickoff AS "end", false AS ongoing, match_ids, total_v::int AS value
           FROM win WHERE n = ${size} AND total_v >= ${atLeast}::int
           ORDER BY kickoff DESC LIMIT ${p.add(limit * 25)}`,
    values: p.values,
  };
}

/** Earliest match the scenario could have looked at, given the filters. */
export function buildCoverageQuery(s: Scenario, inputs: Record<string, number>, f: Filters): Query {
  const p = new Params();
  const from = fromWhere(s, inputs, f, p, { detail: "ok", appearancesOnly: false });
  return { text: `SELECT min(r.kickoff) AS first ${from}`, values: p.values };
}

/** How many matches were left out for lacking detail (for the data note). */
export function buildExcludedQuery(s: Scenario, inputs: Record<string, number>, f: Filters): Query | null {
  if (s.needs === "results") return null;
  const p = new Params();
  if (s.subject === "player" && s.who.column === "player_id") {
    // matches of the clubs the player was at, while there, that lack the needed detail
    const pid = p.add(inputs[s.who.input]);
    const where = filterClauses(s, f, p, clubRow("t", "m", "c"), "excluded");
    return {
      text: `SELECT count(*)::int AS n
             FROM team_matches t JOIN matches m ON m.id = t.match_id JOIN competitions c ON c.id = t.competition_id
             JOIN (${stintsSql(pid, f, p)}) s ON s.team_id = t.team_id AND t.kickoff BETWEEN s.a AND s.b
             WHERE ${where.join(" AND ")}`,
      values: p.values,
    };
  }
  // club / manager / league: count that entity's matches in team_matches
  const teamish: Scenario = { ...s, subject: "team" };
  const from = fromWhere(teamish, inputs, f, p, { detail: "excluded", appearancesOnly: false });
  return { text: `SELECT count(DISTINCT r.match_id)::int AS n ${from}`, values: p.values };
}
