import { describe, expect, it } from "vitest";
import { SCENARIOS } from "../src/scenarios/index.ts";
import { InputError, resolveInputs, ScenarioError, validateScenario } from "../src/validate.ts";
import { buildCoverageQuery, buildExcludedQuery, buildQuery } from "../src/sql.ts";
import type { Scenario } from "../src/types.ts";

const base: Scenario = {
  id: "t", scope: "club", category: "x", title: "Last time {club} won {n} in a row",
  subject: "team", who: { input: "club", column: "team_id" }, shape: "run",
  condition: { field: "result", op: "=", value: "W" }, run: { length: { input: "n" } },
  inputs: { club: { kind: "club", label: "club" }, n: { kind: "number", label: "games", min: 2, max: 30, default: 5 } },
  needs: "results",
};

describe("scenario validation", () => {
  it("accepts every scenario in the catalogue", () => {
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(20);
    for (const s of SCENARIOS) expect(() => validateScenario(s)).not.toThrow();
  });

  it("rejects unknown fields", () => {
    expect(() => validateScenario({ ...base, condition: { field: "xg", op: ">=", value: 1 } })).toThrow(ScenarioError);
  });

  it("rejects a run without a length", () => {
    expect(() => validateScenario({ ...base, run: undefined })).toThrow(/run.length/);
  });

  it("rejects a placeholder with no input", () => {
    expect(() => validateScenario({ ...base, title: "Last time {club} beat {rival}" })).toThrow(/rival/);
  });

  it("rejects a who input that doesn't match its column", () => {
    expect(() => validateScenario({ ...base, who: { input: "club", column: "player_id" } })).toThrow(/team_id/);
  });

  it("an id field only compares, with '=', to an entity input", () => {
    const vs = (value: number | { input: string }, op: "=" | ">=" = "=") =>
      validateScenario({ ...base, shape: "single", run: undefined, title: "Last time {club} beat {opp}",
        inputs: { club: base.inputs.club!, opp: { kind: "club", label: "opponent" } },
        condition: { all: [{ field: "opponent_id", op, value }, { field: "result", op: "=", value: "W" }] } });
    expect(() => vs({ input: "opp" })).not.toThrow();
    expect(() => vs(8650)).toThrow(/entity input/);
    expect(() => vs({ input: "opp" }, ">=")).toThrow(/entity input/);
  });

  it("rejects an invalid result value", () => {
    expect(() => validateScenario({ ...base, condition: { field: "result", op: "=", value: "win" } })).toThrow(/W, D or L/);
  });
});

describe("inputs", () => {
  it("fills defaults", () => {
    expect(resolveInputs(base, { scenarioId: "t", inputs: { club: 8634 } })).toEqual({ club: 8634, n: 5 });
  });

  it("rejects numbers out of range, fractions, unknown inputs and missing entities", () => {
    expect(() => resolveInputs(base, { scenarioId: "t", inputs: { club: 1, n: 99 } })).toThrow(InputError);
    expect(() => resolveInputs(base, { scenarioId: "t", inputs: { club: 1, n: 2.5 } })).toThrow(InputError);
    expect(() => resolveInputs(base, { scenarioId: "t", inputs: { club: 1, evil: 1 } })).toThrow(InputError);
    expect(() => resolveInputs(base, { scenarioId: "t", inputs: {} })).toThrow(/club/);
  });
});

describe("sql filters are applied the same way by every query", () => {
  const player = SCENARIOS.find((s) => s.id === "player_scored_run")!;
  const started = SCENARIOS.find((s) => s.id === "player_started_run")!;
  const f = { competition: "league" as const, venue: "home" as const, opponentId: 8633, asOf: new Date("2020-01-01") };
  const expectAll = (q: { values: unknown[] } | null) =>
    expect(q?.values).toEqual(expect.arrayContaining(["league", true, 8633, "2020-01-01T00:00:00.000Z"]));

  it("main, coverage and data-note queries all carry every filter", () => {
    for (const s of [player, started]) {
      expectAll(buildQuery(s, { player: 1, n: 3 }, f, 5));
      expectAll(buildCoverageQuery(s, { player: 1, n: 3 }, f));
      expectAll(buildExcludedQuery(s, { player: 1, n: 3 }, f));
    }
  });
});

describe("sql", () => {
  it("never puts input values into the SQL text", () => {
    const q = buildQuery(base, { club: 8634, n: 7 }, { competition: "league", venue: "home", opponentId: 8633 }, 5);
    expect(q.text).not.toContain("8634");
    expect(q.text).not.toContain("8633");
    expect(q.values).toEqual(expect.arrayContaining([8634, 8633, "league", true, 7]));
  });
});
