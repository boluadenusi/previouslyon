import "server-only";
import { db, SCENARIOS } from "@previouslyon/engine";
import type { BuilderInitial } from "@/components/Builder";
import type { Loaded } from "./answers";
import { answerPath } from "./askParams";
import { questionText } from "./builderInitial";

export interface QuestionLink { href: string; text: string }
export interface HeadToHead {
  club: string; opponent: string; w: number; d: number; l: number;
  /** "last time {club} beat / drew with / lost to {opponent}" */
  hrefs: { w: string; d: string; l: string };
}
export interface AnswerExtras { tries: QuestionLink[]; h2h: HeadToHead | null; related: QuestionLink[] }

type Values = BuilderInitial["values"];

/** The same question one step either side on its main number ("won 4 / 6 in a row"). */
function tries({ scenario: s, ask }: Loaded, values: Values): QuestionLink[] {
  const key = s.relax;
  const inp = key ? s.inputs[key] : undefined;
  if (!key || inp?.kind !== "number") return [];
  const n = ask.inputs[key]!;
  return [n - 1, n + 1].filter((v) => v >= inp.min && v <= inp.max).map((v) => ({
    href: answerPath({ ...ask, inputs: { ...ask.inputs, [key]: v } }),
    text: questionText(s, { ...values, [key]: v }),
  }));
}

/** Other questions in the same scope that take the same people, same category first. */
function related({ scenario: s }: Loaded, values: Values): QuestionLink[] {
  return SCENARIOS
    .filter((x) => x.id !== s.id && x.scope === s.scope)
    .filter((x) => Object.entries(x.inputs).every(([k, inp]) => inp.kind === "number" || (values[k] && typeof values[k] === "object")))
    .sort((a, b) => Number(b.category === s.category) - Number(a.category === s.category))
    .slice(0, 3)
    .map((x) => {
      const inputs: Record<string, number> = {};
      const v: Values = {};
      for (const [k, inp] of Object.entries(x.inputs)) {
        const cur = values[k];
        if (inp.kind === "number") v[k] = inp.default;
        else if (cur && typeof cur === "object") { inputs[k] = cur.id; v[k] = cur; }
      }
      return { href: answerPath({ scenarioId: x.id, inputs }), text: questionText(x, v) };
    });
}

/**
 * Club questions: the club's record against one opponent since 2016. The opponent is the question's own
 * (an opponent input or the "against" filter), otherwise whoever they played in the latest occurrence's last game.
 */
async function headToHead({ scenario: s, ask, answer: a }: Loaded, values: Values): Promise<HeadToHead | null> {
  const club = values.club;
  if (s.scope !== "club" || !club || typeof club !== "object") return null;
  const pool = db();
  let opp = typeof values.opponent === "object" && values.opponent ? values.opponent.id : ask.filters?.opponentId;
  const lastMatch = a.latest?.matches.at(-1);
  if (opp === undefined && lastMatch) {
    const r = await pool.query<{ opponent_id: number }>(
      "SELECT opponent_id FROM team_matches WHERE match_id = $1 AND team_id = $2", [lastMatch.id, club.id]);
    opp = r.rows[0]?.opponent_id;
  }
  if (opp === undefined) return null;
  const r = await pool.query<{ w: number; d: number; l: number; name: string }>(
    `SELECT count(*) FILTER (WHERE t.result = 'W')::int AS w, count(*) FILTER (WHERE t.result = 'D')::int AS d,
            count(*) FILTER (WHERE t.result = 'L')::int AS l, (SELECT name FROM teams WHERE id = $2) AS name
       FROM team_matches t WHERE t.team_id = $1 AND t.opponent_id = $2`, [club.id, opp]);
  const row = r.rows[0];
  if (!row || row.w + row.d + row.l === 0) return null;
  const href = (id: string) => answerPath({ scenarioId: id, inputs: { club: club.id, opponent: opp } });
  return {
    club: club.name, opponent: row.name, w: row.w, d: row.d, l: row.l,
    hrefs: { w: href("club_beat"), d: href("club_drew_with"), l: href("club_lost_to") },
  };
}

export async function answerExtras(loaded: Loaded, values: Values): Promise<AnswerExtras> {
  return { tries: tries(loaded, values), related: related(loaded, values), h2h: await headToHead(loaded, values) };
}
