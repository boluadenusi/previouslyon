import type { Scenario } from "../types.ts";
import { validateScenario } from "../validate.ts";
import { CLUB } from "./club.ts";
import { LEAGUE } from "./league.ts";
import { MANAGER } from "./manager.ts";
import { PLAYER } from "./player.ts";

export const SCENARIOS: Scenario[] = [...PLAYER, ...CLUB, ...MANAGER, ...LEAGUE];

// Fail at load time, not when someone asks.
const seen = new Set<string>();
for (const s of SCENARIOS) {
  if (seen.has(s.id)) throw new Error(`duplicate scenario id ${s.id}`);
  seen.add(s.id);
  validateScenario(s);
}
