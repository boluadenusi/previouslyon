import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@previouslyon/engine/scenarios";
import { InputError } from "@previouslyon/engine/validate";
import { askFromParams, answerPath, paramsFromAsk } from "./askParams";

const wonRun = SCENARIOS.find((s) => s.id === "club_won_run")!;

describe("askParams", () => {
  it("round-trips a question through its URL", () => {
    const ask = askFromParams(wonRun, { club: "9825", n: "8", comp: "league", venue: "home", vs: "8650", asof: "2020-01-01" });
    expect(ask).toEqual({
      scenarioId: "club_won_run",
      inputs: { club: 9825, n: 8 },
      filters: { competition: "league", venue: "home", opponentId: 8650, asOf: new Date("2020-01-01T00:00:00Z") },
    });
    const back = askFromParams(wonRun, Object.fromEntries(new URLSearchParams(paramsFromAsk(ask))));
    expect(back).toEqual(ask);
    expect(answerPath(ask)).toBe("/q/club_won_run?club=9825&n=8&comp=league&venue=home&vs=8650&asof=2020-01-01");
  });

  it("takes a specific competition id and ignores tracking junk", () => {
    const ask = askFromParams(wonRun, { club: "1", comp: "47", utm_source: "x", fbclid: "y" });
    expect(ask.filters).toEqual({ competition: 47 });
    expect(ask.inputs).toEqual({ club: 1 });
  });

  it("accepts ESPN-only ids (1e9 + ESPN id)", () => {
    expect(askFromParams(wonRun, { club: "1000021455" }).inputs).toEqual({ club: 1000021455 });
  });

  it("rejects malformed values with an InputError", () => {
    for (const bad of [{ club: "abc" }, { club: "1", n: "2.5" }, { club: "1", venue: "moon" }, { club: "1", asof: "yesterday" }, { club: "1", comp: "ucl" }])
      expect(() => askFromParams(wonRun, bad)).toThrow(InputError);
  });
});
