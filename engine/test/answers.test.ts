// Known facts, checked against the real database. Each test pins a competition and an
// "as of" date so loading more seasons or competitions doesn't change the answer.
import { afterAll, describe, expect, it } from "vitest";
import { ask, closeDb, search } from "../src/index.ts";
import type { EntityKind } from "../src/types.ts";

const PL = 47;
const LALIGA = 87;
const day = (iso: string | undefined) => iso?.slice(0, 10);

async function id(kind: EntityKind, name: string): Promise<number> {
  const hit = (await search(kind, name, 1))[0];
  if (!hit) throw new Error(`${kind} '${name}' not in database`);
  return hit.id;
}

afterAll(closeDb);

describe("single-match scenarios", () => {
  it("Barcelona hat-tricks in 2016/17: Neymar, then Arda Turan", async () => {
    const a = await ask({
      scenarioId: "club_player_scored_n",
      inputs: { club: await id("club", "Barcelona"), n: 3 },
      filters: { asOf: new Date("2017-07-01") },
    });
    expect(a.status).toBe("found");
    expect(a.latest?.entity.name).toBe("Neymar");
    expect(day(a.latest?.end)).toBe("2017-05-14");
    expect(a.latest?.value).toBe(3);
    expect(a.previous?.entity.name).toBe("Arda Turan");
    expect(a.previous?.matches[0]?.competition).toBe("Copa del Rey");
  });

  it("no one scored 5 in a Premier League game; close result is Cole Palmer's 4", async () => {
    const a = await ask({
      scenarioId: "league_player_scored_n",
      inputs: { competition: PL, n: 5 },
      filters: { asOf: new Date("2025-06-01") },
    });
    expect(a.status).toBe("none");
    expect(a.coverageFrom).toBe("Aug 2016");
    expect(a.close?.latest?.entity.name).toBe("Cole Palmer");
    expect(day(a.close?.latest?.end)).toBe("2024-09-28");
  });

  it("Manchester United's 7-0 at Anfield", async () => {
    const a = await ask({
      scenarioId: "club_lost_by_n",
      inputs: { club: await id("club", "Manchester United"), n: 7 },
      filters: { competition: PL, asOf: new Date("2024-01-01") },
    });
    const m = a.latest?.matches[0];
    expect(day(m?.kickoff)).toBe("2023-03-05");
    expect([m?.home, m?.homeScore, m?.awayScore]).toEqual(["Liverpool", 7, 0]);
  });

  it("Messi had no 4-goal league game in 2016/17", async () => {
    const a = await ask({
      scenarioId: "player_scored_n",
      inputs: { player: await id("player", "Lionel Messi"), n: 4 },
      filters: { competition: LALIGA, asOf: new Date("2017-07-01") },
    });
    expect(a.status).toBe("none");
    expect(a.latest).toBeNull();
  });
});

describe("run scenarios", () => {
  it("Guardiola's record 18 straight Premier League wins", async () => {
    const a = await ask({
      scenarioId: "manager_won_run",
      inputs: { coach: await id("coach", "guardiola"), n: 18 },
      filters: { competition: PL, asOf: new Date("2018-06-30") },
    });
    expect(a.latest?.length).toBe(18);
    expect(day(a.latest?.start)).toBe("2017-08-26");
    expect(day(a.latest?.end)).toBe("2017-12-27");
  });

  it("Liverpool's 24 straight home league wins", async () => {
    const a = await ask({
      scenarioId: "club_won_run",
      inputs: { club: await id("club", "Liverpool"), n: 20 },
      filters: { competition: PL, venue: "home", asOf: new Date("2020-08-01") },
    });
    expect(a.latest?.length).toBe(24);
    expect(day(a.latest?.start)).toBe("2019-02-09");
    expect(a.latest?.ongoing).toBe(false);
  });

  it("a relegated club's last run is over, not 'happening now'", async () => {
    // Huddersfield went down in May 2019 on a long winless run and left the data
    const a = await ask({
      scenarioId: "club_winless_run",
      inputs: { club: await id("club", "Huddersfield"), n: 5 },
      filters: { competition: PL, asOf: new Date("2025-06-01") },
    });
    expect(day(a.latest?.end)).toBe("2019-05-12");
    expect(a.latest?.ongoing).toBe(false);
    expect(a.status).toBe("found");
  });

  it("a run still going at the as-of date is marked ongoing", async () => {
    const a = await ask({
      scenarioId: "club_won_run",
      inputs: { club: await id("club", "Barcelona"), n: 5 },
      filters: { competition: LALIGA, asOf: new Date("2017-07-01") },
    });
    expect(a.status).toBe("ongoing");
    expect(a.latest?.ongoing).toBe(true);
    expect(day(a.latest?.end)).toBe("2017-05-21");
  });
});

describe("appearance scenarios", () => {
  it("van Dijk started 94 league games in a row until his knee injury at Everton", async () => {
    const a = await ask({
      scenarioId: "player_started_run",
      inputs: { player: await id("player", "Virgil van Dijk"), n: 30 },
      filters: { competition: PL, asOf: new Date("2021-03-01") },
    });
    expect(a.latest?.length).toBe(94);
    expect(day(a.latest?.end)).toBe("2020-10-17");
    // Liverpool kept playing while he was injured, so the run is over, not ongoing
    expect(a.latest?.ongoing).toBe(false);
    expect(a.status).toBe("found");
  });

  it("games after a player has left their club don't count as 'not starting'", async () => {
    const a = await ask({
      scenarioId: "player_not_started_run",
      inputs: { player: await id("player", "Mesut Özil"), n: 5 },
      filters: { competition: PL, asOf: new Date("2026-01-01") },
    });
    expect(a.latest?.length).toBeLessThan(40);
    expect(day(a.latest?.end)! < "2021-02-01").toBe(true);
  });
});

describe("discipline scenarios", () => {
  it("red cards for managers and staff don't count (Everton 2-2 Liverpool had 2 player reds)", async () => {
    const a = await ask({
      scenarioId: "league_red_cards_n",
      inputs: { competition: PL, n: 3 },
      filters: { asOf: new Date("2025-03-01") },
    });
    const all = [a.latest, a.previous, ...a.earlier].filter((o) => o !== null);
    expect(all.flatMap((o) => o.matches.map((m) => day(m.kickoff)))).not.toContain("2025-02-12");
  });

  it("Everton 2-2 Liverpool counts as a 2-red-card game", async () => {
    const a = await ask({
      scenarioId: "league_red_cards_n",
      inputs: { competition: PL, n: 2 },
      filters: { asOf: new Date("2025-02-13") },
    });
    expect(day(a.latest?.end)).toBe("2025-02-12");
    expect(a.latest?.value).toBe(2);
  });
});

describe("window scenarios", () => {
  it("Salah's 7 in 5 (Nov-Dec 2024) is the near miss for 8 in 5", async () => {
    const a = await ask({
      scenarioId: "player_goals_in_window",
      inputs: { player: await id("player", "Mohamed Salah"), g: 8, n: 5 },
      filters: { competition: PL, asOf: new Date("2025-01-01") },
    });
    expect(a.status).toBe("none");
    expect(a.close?.latest?.value).toBe(7);
    expect(day(a.close?.latest?.end)).toBe("2024-12-22");
    expect(a.close?.latest?.matches).toHaveLength(5);
  });
});

describe("search", () => {
  it("ignores accents and case", async () => {
    const [hit] = await search("player", "luis suarez", 1);
    expect(hit?.name).toBe("Luis Suárez");
  });
});
