import type { Answer } from "@previouslyon/engine/types";

export interface Stamp {
  text: string;
  tone: "accent" | "filled" | "win";
}

/** One stamp per answer; the most remarkable fact wins. */
export function stampFor(a: Answer): Stamp {
  const l = a.latest;
  if (!l) return { text: `not since ${a.coverageFrom?.match(/\d{4}/)?.[0] ?? "2016"}`, tone: "accent" };
  if (l.ongoing) return { text: "still going", tone: "filled" };
  if (l.length > 1 && a.longest && l.length >= a.longest.length) return { text: "record", tone: "win" };
  if (!a.previous) return { text: "one of a kind", tone: "accent" };
  return { text: `${(a.gapDays ?? 0).toLocaleString("en-GB")} days between`, tone: "accent" };
}
