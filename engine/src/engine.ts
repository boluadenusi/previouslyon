import type pg from "pg";
import { db } from "./db.ts";
import { buildCoverageQuery, buildExcludedQuery, buildQuery, partitionOf } from "./sql.ts";
import { SCENARIOS } from "./scenarios/index.ts";
import { InputError, resolveInputs } from "./validate.ts";
import type { Answer, Ask, Filters, MatchSummary, Occurrence, Scenario } from "./types.ts";

const DAY = 86_400_000;

interface Row {
  entity_id: number;
  length: number;
  start: Date;
  end: Date;
  ongoing: boolean;
  match_ids: string[];
  value: number | null;
  ended_by: string | null;
}

// Result on the day for the occurrence's own club: the club itself, the player's club, or the manager's club.
const SIDE_SQL = {
  team_id: `SELECT match_id, team_id AS e, result FROM team_matches WHERE match_id = ANY($1) AND team_id = ANY($2)`,
  coach_id: `SELECT match_id, coach_id AS e, result FROM team_matches WHERE match_id = ANY($1) AND coach_id = ANY($2)`,
  player_id: `SELECT pm.match_id, pm.player_id AS e, tm.result FROM player_matches pm
              JOIN team_matches tm ON tm.match_id = pm.match_id AND tm.team_id = pm.team_id
              WHERE pm.match_id = ANY($1) AND pm.player_id = ANY($2)`,
} as const;

async function sideResults(client: pg.Pool, s: Scenario, matchIds: number[], entityIds: number[]): Promise<Map<string, MatchSummary["result"]>> {
  if (!matchIds.length) return new Map();
  const res = await client.query<{ match_id: string; e: number; result: MatchSummary["result"] }>(
    SIDE_SQL[partitionOf(s)], [matchIds, entityIds]);
  return new Map(res.rows.map((r) => [`${r.e}:${r.match_id}`, r.result]));
}

export function getScenario(id: string): Scenario {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new InputError(`unknown scenario '${id}'`);
  return s;
}

/** Overlapping windows describe the same hot streak: keep the latest, then the next one that ends before it began. */
function distinct(rows: Row[], shape: Scenario["shape"]): Row[] {
  if (shape !== "window") return rows;
  const out: Row[] = [];
  const earliestKept = new Map<number, number>();
  for (const r of rows) {
    const cut = earliestKept.get(r.entity_id);
    if (cut !== undefined && r.end.getTime() >= cut) continue;
    out.push(r);
    earliestKept.set(r.entity_id, r.start.getTime());
  }
  return out;
}

async function names(client: pg.Pool, s: Scenario, ids: number[]): Promise<Map<number, string>> {
  if (!ids.length) return new Map();
  const table = { player_id: "players", team_id: "teams", coach_id: "coaches" }[partitionOf(s)];
  const res = await client.query<{ id: number; name: string }>(`SELECT id, name FROM ${table} WHERE id = ANY($1)`, [ids]);
  return new Map(res.rows.map((r) => [r.id, r.name]));
}

async function matchSummaries(client: pg.Pool, ids: number[]): Promise<Map<number, MatchSummary>> {
  if (!ids.length) return new Map();
  const res = await client.query(
    `SELECT m.id, m.kickoff, c.name AS competition, ht.name AS home, at.name AS away, m.home_score, m.away_score,
            m.decided_by, m.home_pens, m.away_pens
     FROM matches m JOIN competitions c ON c.id = m.competition_id
     JOIN teams ht ON ht.id = m.home_team_id JOIN teams at ON at.id = m.away_team_id
     WHERE m.id = ANY($1)`,
    [ids],
  );
  return new Map(
    res.rows.map((r) => [
      Number(r.id),
      {
        id: Number(r.id), kickoff: (r.kickoff as Date).toISOString(), competition: r.competition,
        home: r.home, away: r.away, homeScore: r.home_score, awayScore: r.away_score,
        decidedBy: r.decided_by, homePens: r.home_pens, awayPens: r.away_pens,
      },
    ]),
  );
}

async function occurrences(client: pg.Pool, s: Scenario, rows: Row[]): Promise<Occurrence[]> {
  const entities = [...new Set(rows.map((r) => r.entity_id))];
  const matchIds = [...new Set(rows.flatMap((r) => [...r.match_ids, ...(r.ended_by ? [r.ended_by] : [])].map(Number)))];
  const [nm, ms, side] = await Promise.all([
    names(client, s, entities), matchSummaries(client, matchIds), sideResults(client, s, matchIds, entities),
  ]);
  // a copy per occurrence: the same match can be a W for one entity and an L for another
  const withResult = (e: number, id: string | number): MatchSummary | null => {
    const m = ms.get(Number(id));
    return m ? { ...m, result: side.get(`${e}:${id}`) } : null;
  };
  return rows.map((r) => ({
    entity: { id: r.entity_id, name: nm.get(r.entity_id) ?? `#${r.entity_id}` },
    start: r.start.toISOString(),
    end: r.end.toISOString(),
    length: r.length,
    value: r.value ?? undefined,
    ongoing: r.ongoing,
    matches: r.match_ids.map((id) => withResult(r.entity_id, id)).filter((m) => m !== null),
    endedBy: r.ended_by ? withResult(r.entity_id, r.ended_by) : null,
  }));
}

async function entityLabel(client: pg.Pool, kind: string, id: number): Promise<string> {
  const table = { player: "players", club: "teams", coach: "coaches", competition: "competitions" }[kind];
  if (!table) return String(id);
  const r = await client.query<{ name: string }>(`SELECT name FROM ${table} WHERE id = $1`, [id]);
  if (!r.rows[0]) throw new InputError(`unknown ${kind} ${id}`);
  return r.rows[0].name;
}

const COMP_PHRASE: Record<string, string> = { league: " in the league", cup: " in domestic cups", uefa: " in Europe" };

export async function renderQuestion(client: pg.Pool, s: Scenario, inputs: Record<string, number>, f: Filters): Promise<string> {
  let q = s.title;
  for (const [name, inp] of Object.entries(s.inputs)) {
    const v = inputs[name]!;
    q = q.replaceAll(`{${name}}`, inp.kind === "number" ? String(v) : await entityLabel(client, inp.kind, v));
  }
  const comp = f.competition ?? "all";
  if (typeof comp === "number" && s.who.column !== "competition_id") q += ` in the ${await entityLabel(client, "competition", comp)}`;
  else if (typeof comp === "string" && comp !== "all") q += COMP_PHRASE[comp];
  if (f.venue === "home") q += " at home";
  if (f.venue === "away") q += " away from home";
  if (f.opponentId !== undefined) q += ` against ${await entityLabel(client, "club", f.opponentId)}`;
  return q;
}

function monthYear(d: Date): string {
  return d.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}

async function run(client: pg.Pool, s: Scenario, inputs: Record<string, number>, f: Filters, limit: number,
                   order: "recent" | "longest" = "recent"): Promise<Occurrence[]> {
  const q = buildQuery(s, inputs, f, limit, order);
  const res = await client.query<Row>(q.text, q.values);
  return occurrences(client, s, distinct(res.rows, s.shape).slice(0, limit));
}

/** Answer one question. */
export async function ask(req: Ask): Promise<Answer> {
  const client = db();
  const s = getScenario(req.scenarioId);
  const inputs = resolveInputs(s, req);
  const f: Filters = { ...(req.filters ?? {}) };
  if (s.who.column === "competition_id") f.competition = inputs[s.who.input]!; // league scope: stay in that competition

  // longest run of any length under the same filters (for "record" and "longest since 2016")
  const lengthInput = s.shape === "run" && typeof s.run!.length === "object" ? s.run!.length.input : null;
  const [occ, longest, question, coverage, excluded] = await Promise.all([
    run(client, s, inputs, f, 12), // latest, previous and up to 10 earlier: enough for the timeline
    lengthInput ? run(client, s, { ...inputs, [lengthInput]: 1 }, f, 1, "longest").then((r) => r[0] ?? null) : null,
    renderQuestion(client, s, inputs, f),
    (async () => {
      const q = buildCoverageQuery(s, inputs, f);
      return (await client.query<{ first: Date | null }>(q.text, q.values)).rows[0]?.first ?? null;
    })(),
    (async () => {
      const q = buildExcludedQuery(s, inputs, f);
      return q ? ((await client.query<{ n: number }>(q.text, q.values)).rows[0]?.n ?? 0) : 0;
    })(),
  ]);

  // Close result: the same question one notch easier, shown only when it adds something,
  // i.e. there's no answer at all or the near miss is more recent than the real thing.
  let close: Answer["close"] = null;
  if (s.relax) {
    const inp = s.inputs[s.relax]!;
    const lowered = inputs[s.relax]! - 1;
    if (inp.kind === "number" && lowered >= inp.min) {
      const relaxed = { ...inputs, [s.relax]: lowered };
      const [c] = await run(client, s, relaxed, f, 1);
      const main = occ[0];
      if (c && (!main || Date.parse(c.end) > Date.parse(main.end)))
        close = { question: await renderQuestion(client, s, relaxed, f), latest: c };
    }
  }

  const [latest = null, previous = null, ...earlier] = occ;
  const gap = latest && previous ? Math.round((Date.parse(latest.end) - Date.parse(previous.end)) / DAY) : null;
  const needsWord = s.needs === "lineups" ? "lineups" : "goal details";
  return {
    scenarioId: s.id,
    question,
    status: !latest ? "none" : latest.ongoing ? "ongoing" : "found",
    latest,
    previous,
    gapDays: gap,
    earlier,
    longest,
    close,
    coverageFrom: coverage ? monthYear(coverage) : null,
    dataNote: excluded > 0
      ? `${excluded} match${excluded === 1 ? "" : "es"} without ${needsWord} (mostly older cup games) couldn't be checked.`
      : null,
  };
}
