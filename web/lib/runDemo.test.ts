import { describe, expect, it } from "vitest";
import { latestRun, type Result } from "./runDemo";

const r = (s: string) => [...s] as Result[];

describe("latestRun", () => {
  it("finds the most recent run of at least n wins, not the longest", () => {
    expect(latestRun(r("WWWWWLWWWDL"), 3)).toEqual({ run: { start: 6, end: 8 }, ongoing: false, gamesSince: 2 });
  });
  it("a run that reaches the latest game is still going", () => {
    expect(latestRun(r("LWWW"), 3)).toEqual({ run: { start: 1, end: 3 }, ongoing: true, gamesSince: 0 });
  });
  it("a run at the very start counts", () => {
    expect(latestRun(r("WWWD"), 3)).toEqual({ run: { start: 0, end: 2 }, ongoing: false, gamesSince: 1 });
  });
  it("a longer run counts for a smaller n; too short never counts", () => {
    expect(latestRun(r("DWWWWD"), 2)?.run).toEqual({ start: 1, end: 4 });
    expect(latestRun(r("WWDWWL"), 3)).toEqual({ run: null, ongoing: false, gamesSince: 0 });
  });
});
