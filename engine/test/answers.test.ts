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

  it("each run game carries the club's result, plus the game that ended it and the longest run", async () => {
    const a = await ask({
      scenarioId: "club_won_run",
      inputs: { club: await id("club", "Liverpool"), n: 20 },
      filters: { competition: PL, venue: "home", asOf: new Date("2021-06-01") },
    });
    const run = a.latest!;
    expect(run.length).toBe(24);
    expect(run.matches.every((m) => m.result === "W")).toBe(true);
    // next home league game: Liverpool 1-1 Burnley, 11 Jul 2020
    expect(day(run.endedBy?.kickoff)).toBe("2020-07-11");
    expect(run.endedBy?.result).toBe("D");
    expect(a.longest?.length).toBe(24);
  });

  it("manager runs take the result from the manager's club, and player runs from the player's club", async () => {
    const g = await ask({
      scenarioId: "manager_won_run",
      inputs: { coach: await id("coach", "guardiola"), n: 18 },
      filters: { competition: PL, asOf: new Date("2018-06-30") },
    });
    expect(g.latest!.matches.every((m) => m.result === "W")).toBe(true);
    expect(day(g.latest!.endedBy?.kickoff)).toBe("2017-12-31"); // 0-0 at Crystal Palace
    expect(g.latest!.endedBy?.result).toBe("D");
    const vvd = await ask({
      scenarioId: "player_started_run",
      inputs: { player: await id("player", "Virgil van Dijk"), n: 30 },
      filters: { competition: PL, asOf: new Date("2021-03-01") },
    });
    expect(vvd.latest!.matches.every((m) => m.result !== undefined)).toBe(true);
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

describe("runs never jump over seasons we don't have", () => {
  // Season a match belongs to: Aug-Jun football years, e.g. 2019-03-01 -> 2018
  const seasonOf = (iso: string) => {
    const d = new Date(iso);
    return d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  };
  const yoYo = ["Málaga", "Southampton", "Norwich City", "Fulham", "Burnley", "Las Palmas"];

  it("Málaga's winless run is this season's, not one glued to their 2018 relegation", async () => {
    const a = await ask({
      scenarioId: "club_winless_run",
      inputs: { club: await id("club", "Málaga"), n: 10 },
      filters: { competition: LALIGA, asOf: new Date("2026-12-01") },
    });
    expect(a.latest).not.toBeNull();
    expect(a.latest!.matches.every((m) => m.kickoff >= "2026-07-01")).toBe(true);
  });

  it.each(["club_winless_run", "club_lost_run", "club_unbeaten_run", "club_won_run"])(
    "%s: every match in a run is in the same or the next season as the one before",
    async (scenarioId) => {
      for (const club of yoYo) {
        const a = await ask({ scenarioId, inputs: { club: await id("club", club), n: 2 }, filters: {} });
        for (const o of [a.latest, a.previous, ...a.earlier].filter((x) => x !== null)) {
          const seasons = o.matches.map((m) => seasonOf(m.kickoff));
          seasons.slice(1).forEach((y, i) => expect(y - seasons[i]!, `${club} ${o.start}`).toBeLessThanOrEqual(1));
        }
      }
    },
  );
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

describe("head to head, goal timeline and history scenarios", () => {
  it("Arsenal's last league defeat to Liverpool: Szoboszlai's free kick at Anfield", async () => {
    const a = await ask({
      scenarioId: "club_lost_to",
      inputs: { club: await id("club", "Arsenal"), opponent: await id("club", "Liverpool") },
      filters: { competition: PL, asOf: new Date("2025-12-01") },
    });
    const m = a.latest?.matches[0];
    expect(day(m?.kickoff)).toBe("2025-08-31");
    expect([m?.home, m?.homeScore, m?.awayScore, m?.away]).toEqual(["Liverpool", 1, 0, "Arsenal"]);
  });

  it("Arsenal's three straight draws in April 2023 ended 3-3 with Southampton", async () => {
    const a = await ask({
      scenarioId: "club_draw_run",
      inputs: { club: await id("club", "Arsenal"), n: 3 },
      filters: { competition: PL, asOf: new Date("2024-01-01") },
    });
    expect(day(a.latest?.end)).toBe("2023-04-21");
    expect(a.latest?.matches.at(-1)?.away).toBe("Southampton");
  });

  it("Haaland's last goal against a former club is against Dortmund", async () => {
    const haaland = await id("player", "Erling Haaland");
    const former = await ask({ scenarioId: "player_vs_former_club", inputs: { player: haaland }, filters: { asOf: new Date("2025-12-01") } });
    expect(day(former.latest?.end)).toBe("2025-11-05");
    expect(former.latest?.matches[0]?.away).toBe("Borussia Dortmund");
  });

  it("Haaland's 35', 45+3', 54' against Wolves is a 23-minute hat-trick once stoppage time counts", async () => {
    // minutes of play: 35, 45 + 3 = 48, and 54 + the 4-minute first-half board = 58; so 23, not the 19 the clock gives
    // (needs the board minutes: matches loaded or reloaded after migration 004)
    const haaland = await id("player", "Erling Haaland");
    const within = (n: number) =>
      ask({ scenarioId: "player_fast_hat_trick", inputs: { player: haaland, n }, filters: { asOf: new Date("2024-05-05") } });
    const at23 = await within(23);
    expect(day(at23.latest?.end)).toBe("2024-05-04");
    expect(at23.latest?.matches[0]?.away).toBe("Wolverhampton Wanderers");
    expect(day((await within(22)).latest?.end)).not.toBe("2024-05-04");
  });
});

describe("search", () => {
  it("ignores accents and case", async () => {
    const [hit] = await search("player", "luis suarez", 1);
    expect(hit?.name).toBe("Luis Suárez");
  });
});
