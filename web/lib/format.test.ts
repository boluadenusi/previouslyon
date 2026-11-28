import { expect, test } from "vitest";
import { daysSince } from "./format";

test("daysSince counts calendar days, not 24-hour blocks", () => {
  const now = new Date("2026-11-28T15:00:00Z");
  expect(daysSince("2026-11-27T20:00:00Z", now)).toBe(1);
  expect(daysSince("2026-11-28T13:00:00Z", now)).toBe(0);
  expect(daysSince("2026-05-04T19:00:00Z", now)).toBe(208);
});
