import "server-only";
import { entityName } from "@previouslyon/engine";
import type { Ask, EntityKind, Scenario } from "@previouslyon/engine/types";
import type { BuilderInitial } from "@/components/Builder";

const nameOf = async (kind: EntityKind, id: number) => (await entityName(kind, id)) ?? `#${id}`;

/** Builder state for an existing question: its inputs (with entity names) and filters. */
export async function builderInitial(s: Scenario, ask: Ask): Promise<BuilderInitial> {
  const values: BuilderInitial["values"] = {};
  for (const [k, inp] of Object.entries(s.inputs)) {
    const v = ask.inputs[k];
    if (inp.kind === "number") values[k] = v ?? inp.default;
    else values[k] = v ? { id: v, name: await nameOf(inp.kind, v) } : null;
  }
  const f = ask.filters ?? {};
  return {
    scenarioId: s.id, values,
    comp: f.competition !== undefined && s.scope !== "league" ? String(f.competition) : undefined,
    venue: f.venue === "home" || f.venue === "away" ? f.venue : undefined,
    opponent: f.opponentId ? { id: f.opponentId, name: await nameOf("club", f.opponentId) } : null,
  };
}

/** The question in words from the scenario template, e.g. "Last time Arsenal won 6 games in a row". */
export function questionText(s: Scenario, values: BuilderInitial["values"]): string {
  return s.title.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = values[k];
    return typeof v === "number" ? String(v) : v?.name ?? k;
  });
}
