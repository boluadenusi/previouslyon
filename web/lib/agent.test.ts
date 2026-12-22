import { expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { askFromTool } = await import("./agent");

test("tool input becomes an Ask with filters", () => {
  expect(askFromTool({ lookup: "club_lost_by_n", club: 9825, n: 1, venue: "home" })).toEqual({
    scenarioId: "club_lost_by_n", inputs: { club: 9825, n: 1 }, filters: { venue: "home" },
  });
});

test("missing, extra and unknown picks are errors Claude can fix, not silent defaults", () => {
  expect(() => askFromTool({ lookup: "club_lost_by_n", club: 9825 })).toThrow("missing [n]");
  expect(() => askFromTool({ lookup: "club_red_card", club: 9825, n: 2 })).toThrow("not used by this lookup [n]");
  expect(() => askFromTool({ lookup: "nope" })).toThrow("unknown lookup");
});
