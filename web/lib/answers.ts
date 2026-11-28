import "server-only";
import { unstable_cache } from "next/cache";
import { ask, db, measureField, SCENARIOS } from "@previouslyon/engine";
import type { Answer, Ask, Scenario } from "@previouslyon/engine/types";
import { askFromParams, paramsFromAsk } from "./askParams";

export function findScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

// When matches were last saved. Part of the answer cache key, so a data load shows up within a minute
// instead of waiting out each answer's hour.
const dataVersion = unstable_cache(
  async (): Promise<string> =>
    String((await db().query<{ v: Date | null }>("SELECT max(fetched_at) AS v FROM matches")).rows[0]?.v?.getTime() ?? 0),
  ["data-version"],
  { revalidate: 60 },
);

// Answers only change when new matches are loaded (see dataVersion), so an hour's cache is safe.
// Keyed by the canonical query string, so equal questions share one entry.
const cachedAsk = unstable_cache(
  // the version argument only changes the cache key
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (scenarioId: string, qs: string, _version: string): Promise<Answer> =>
    ask(askFromParams(findScenario(scenarioId)!, Object.fromEntries(new URLSearchParams(qs)))),
  ["answer", "v2"], // bump when the Answer shape changes so old cached answers aren't served

  { revalidate: 3600 },
);

export interface Loaded {
  scenario: Scenario;
  ask: Ask;
  answer: Answer;
  /** what an occurrence's number means, e.g. "goals" */
  valueLabel: string | null;
}

/** Throws InputError for bad parameters (the caller shows a friendly message). */
export async function loadAnswer(s: Scenario, params: Record<string, string | string[] | undefined>): Promise<Loaded> {
  const q = askFromParams(s, params);
  const answer = await cachedAsk(s.id, paramsFromAsk(q), await dataVersion());
  return { scenario: s, ask: q, answer, valueLabel: measureField(s)?.label ?? s.window?.field ?? null };
}
