import { describe, expect, it } from "vitest";
import type { Answer, Occurrence } from "@previouslyon/engine/types";
import { stampFor } from "./stamp";

const occ = (o: Partial<Occurrence> = {}): Occurrence => ({
  entity: { id: 1, name: "Arsenal" }, start: "2026-04-25T00:00:00Z", end: "2026-09-12T00:00:00Z",
  length: 9, ongoing: false, matches: [], endedBy: null, ...o,
});
const answer = (a: Partial<Answer> = {}): Answer => ({
  scenarioId: "club_won_run", question: "Last time Arsenal won 8 games in a row", status: "found",
  latest: occ(), previous: occ({ end: "2024-08-24T00:00:00Z" }), gapDays: 749, earlier: [],
  longest: occ({ length: 13 }), close: null, coverageFrom: "Aug 2016", dataNote: null, ...a,
});

describe("stamp", () => {
  it("shows the gap for an ordinary answer", () => {
    expect(stampFor(answer())).toEqual({ text: "749 days between", tone: "accent" });
  });
  it("prefers still going over everything", () => {
    expect(stampFor(answer({ status: "ongoing", latest: occ({ ongoing: true, length: 20 }) })).text).toBe("still going");
  });
  it("marks the longest run as a record", () => {
    expect(stampFor(answer({ latest: occ({ length: 13 }) }))).toEqual({ text: "record", tone: "win" });
  });
  it("says one of a kind when it only ever happened once", () => {
    expect(stampFor(answer({ previous: null, gapDays: null, longest: null, latest: occ({ length: 1 }) })).text).toBe("one of a kind");
  });
  it("says not since the start of the data when it never happened", () => {
    expect(stampFor(answer({ status: "none", latest: null, previous: null }))).toEqual({ text: "not since 2016", tone: "accent" });
  });
});
