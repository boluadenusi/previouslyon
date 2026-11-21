/** The How it works demo: the same rule the engine uses for "won N in a row", over a toy list of results. */

export type Result = "W" | "D" | "L";

export interface DemoAnswer {
  /** index range of the most recent run of at least n wins, oldest first */
  run: { start: number; end: number } | null;
  /** the run reaches the latest game */
  ongoing: boolean;
  /** games played after the run ended */
  gamesSince: number;
}

export function latestRun(results: Result[], n: number): DemoAnswer {
  let end = -1;
  for (let i = results.length - 1, len = 0; i >= -1; i--) {
    if (i >= 0 && results[i] === "W") {
      if (len === 0) end = i;
      len++;
      continue;
    }
    if (len >= n) {
      return { run: { start: i + 1, end }, ongoing: end === results.length - 1, gamesSince: results.length - 1 - end };
    }
    len = 0;
  }
  return { run: null, ongoing: false, gamesSince: 0 };
}

export const NEXT: Record<Result, Result> = { W: "D", D: "L", L: "W" };
