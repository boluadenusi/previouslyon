// Answers a plain-English question: Claude picks a lookup, we run it, Claude words the result.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { ask, SCENARIOS, search } from "@previouslyon/engine";
import { InputError } from "@previouslyon/engine/validate";
import type { Ask, EntityKind, Occurrence } from "@previouslyon/engine/types";
import { answerPath, askFromParams } from "./askParams";

const MODEL = "claude-haiku-5-5";
const MAX_ROUNDS = 6; // most questions need 3: find the name, run the lookup, answer

// Every input name used by any scenario (club, player, n, ...), so new scenarios need no change here.
// Names before numbers: strict mode fills fields in this order, and Claude can't go back to one it passed.
const INPUTS = SCENARIOS.flatMap((s) => Object.entries(s.inputs));
const INPUT_NAMES = [...new Set([
  ...INPUTS.filter(([, i]) => i.kind !== "number"), ...INPUTS.filter(([, i]) => i.kind === "number"),
].map(([name]) => name))];

const TOOLS: Anthropic.Tool[] = [
  {
    name: "find_entity",
    description:
      "Finds the id of a player, club, coach or competition by name. Call this before run_lookup for every name in the question; never guess an id. " +
      "It matches part of the official name, so expand nicknames first (Spurs -> Tottenham, Man Utd -> Manchester United). " +
      "If nothing comes back, try a shorter part of the name, such as the surname. Results are ordered by matches played, most first.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["player", "club", "coach", "competition"] },
        name: { type: "string" },
      },
      required: ["kind", "name"],
      additionalProperties: false,
    },
  },
  {
    name: "run_lookup",
    description:
      "Runs one lookup against the match database and returns the latest time it happened and the time before that. " +
      "Send exactly the inputs shown in {braces} for the lookup you pick: ids from find_entity for names, whole numbers for n and g. " +
      "For a plain loss use club_lost_by_n with n=1, and for a plain win club_won_by_n with n=1. " +
      "The result's 'question' says what was actually looked up; check that it matches what the user asked.\n\nLookups:\n" +
      SCENARIOS.map((s) => `${s.id}: ${s.title}`).join("\n"),
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        lookup: { type: "string", enum: SCENARIOS.map((s) => s.id) },
        ...Object.fromEntries(INPUT_NAMES.map((n) => [n, { type: "integer" }])),
        venue: { type: "string", enum: ["home", "away"], description: "Only home or only away games" },
        comp: { type: "string", description: "Only these games: league, cup, uefa, or a competition id" },
        vs: { type: "integer", description: "Only games against this club id" },
        asof: { type: "string", format: "date", description: "Answer as if today were this date. Only when the user names a past date" },
      },
      required: ["lookup"],
      additionalProperties: false,
    },
  },
];

const system = () => `You answer "when was the last time..." football questions for the site Previously On.
Today is ${new Date().toISOString().slice(0, 10)}. The data covers the top 5 European leagues, their domestic cups and the UEFA club competitions since 2016/17.

- Take every fact from tool results, never from memory.
- Answer in one plain sentence. For a single match give the date, opponent and score. For a run or window give its first and last dates.
- If the lookup found nothing, say it hasn't happened since at least the coverageFrom date.
- If no lookup fits the question, say you can't answer that one. Don't answer a different question instead.
- If a name could mean several people or clubs, pick the one with the most matches and give the full name in your answer.`;

/** Turns Claude's run_lookup input into an Ask. Missing numbers are an error: a silent default would answer another question. */
export function askFromTool(input: Record<string, unknown>): Ask {
  const s = SCENARIOS.find((x) => x.id === input.lookup);
  if (!s) throw new InputError(`unknown lookup '${input.lookup}'`);
  const sent = INPUT_NAMES.filter((n) => input[n] != null);
  const wanted = Object.keys(s.inputs);
  const missing = wanted.filter((n) => !sent.includes(n));
  const extra = sent.filter((n) => !wanted.includes(n));
  if (missing.length || extra.length)
    throw new InputError(`${s.id}: missing [${missing.join(", ")}], not used by this lookup [${extra.join(", ")}]. Filters go in venue, comp, vs, asof.`);
  const params = Object.entries(input).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]);
  return askFromParams(s, Object.fromEntries(params));
}

/** The parts of an occurrence Claude needs. A run's full match list would only cost tokens. */
function brief(o: Occurrence | null) {
  if (!o) return null;
  const { matches, ...rest } = o;
  return { ...rest, match: matches.length === 1 ? matches[0] : undefined };
}

/** What Claude gets back, plus the site's own page for a lookup. */
async function runTool(name: string, input: Record<string, unknown>): Promise<{ result: unknown; href?: string }> {
  if (name === "find_entity") return { result: await search(input.kind as EntityKind, String(input.name), 5) };
  if (name !== "run_lookup") throw new InputError(`unknown tool '${name}'`);
  const q = askFromTool(input);
  const a = await ask(q);
  return {
    href: answerPath(q),
    result: {
      question: a.question, status: a.status, latest: brief(a.latest), previous: brief(a.previous),
      coverageFrom: a.coverageFrom, dataNote: a.dataNote,
    },
  };
}

/** href is the page of the last lookup that ran, if any. onTool is called after each tool runs, so a script can show the steps. */
export async function answerQuestion(
  question: string,
  onTool?: (name: string, input: unknown, result: string) => void,
): Promise<{ answer: string; href?: string }> {
  const client = new Anthropic({ timeout: 20_000 }); // reads ANTHROPIC_API_KEY; a call that hangs is retried after 20s
  const signal = AbortSignal.timeout(45_000); // the whole question, retries included
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
  let href: string | undefined;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const reply = await client.messages.create({ model: MODEL, max_tokens: 4096, system: system(), tools: TOOLS, messages }, { signal });

    if (reply.stop_reason === "end_turn")
      return { answer: reply.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim(), href };
    if (reply.stop_reason !== "tool_use") throw new Error(`Claude stopped early: ${reply.stop_reason}`);

    // Claude has no memory between calls, so its request and our results both join the conversation.
    messages.push({ role: "assistant", content: reply.content });
    const calls = reply.content.filter((b) => b.type === "tool_use");
    const results = await Promise.all(calls.map(async (call): Promise<Anthropic.ToolResultBlockParam> => {
      const input = call.input as Record<string, unknown>;
      let content: string;
      let is_error = false;
      try {
        const out = await runTool(call.name, input);
        content = JSON.stringify(out.result);
        href = out.href ?? href;
      } catch (e) {
        if (!(e instanceof InputError)) throw e;
        content = e.message; // a bad pick: tell Claude so it can correct itself
        is_error = true;
      }
      onTool?.(call.name, input, content);
      return { type: "tool_result", tool_use_id: call.id, content, is_error };
    }));
    messages.push({ role: "user", content: results });
  }
  throw new Error(`no answer after ${MAX_ROUNDS} rounds`);
}
