import "server-only";
import { unstable_cache } from "next/cache";
import { ask, measureField, SCENARIOS } from "@previouslyon/engine";
import type { Answer, Ask, Scenario } from "@previouslyon/engine/types";
import { askFromParams, paramsFromAsk } from "./askParams";

export function findScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

// Answers only change when new matches are loaded, so an hour's cache is safe.
// Keyed by the canonical query string, so equal questions share one entry.
const cachedAsk = unstable_cache(
  async (scenarioId: string, qs: string): Promise<Answer> =>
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
  const answer = await cachedAsk(s.id, paramsFromAsk(q));
  return { scenario: s, ask: q, answer, valueLabel: measureField(s)?.label ?? s.window?.field ?? null };
}
