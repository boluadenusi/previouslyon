import "server-only";
import { findScenario, loadAnswer } from "./answers";
import { headline } from "./format";

/** Questions whose "days since" makes a good headline. The board shows the ones with the longest current gap. */
const CANDIDATES = [
  "/q/club_lost_by_n?club=10260&n=4",
  "/q/club_won_run?club=8650&n=20&venue=home",
  "/q/manager_won_run?coach=41636&n=18",
  "/q/club_player_scored_n?club=8634&n=4",
  "/q/club_scored_n?club=8633&n=7",
  "/q/club_won_by_n?club=10260&n=5",
  "/q/club_won_run?club=9825&n=10",
  "/q/club_lost_run?club=8650&n=3",
  "/q/club_conceded_n?club=8633&n=5",
  "/q/club_won_run?club=8586&n=6",
  "/q/club_won_by_n?club=8650&n=6",
  "/q/player_scored_n?player=30981&n=4",
];

const MIN_DAYS = 200;
const DAY = 86_400_000;

export interface Drought {
  href: string;
  /** "Manchester United lost by 4+ goals" */
  headline: string;
  days: number;
  lastDate: string;
  /** Every occurrence we know of (most recent 12), for the barcode. */
  occurrences: { start: string; end: string }[];
}

export async function loadDroughts(now = new Date()): Promise<{ now: number; items: Drought[] }> {
  const settled = await Promise.allSettled(
    CANDIDATES.map(async (href) => {
      const u = new URL(href, "http://x");
      const s = findScenario(u.pathname.split("/").pop()!);
      if (!s) return null;
      const { answer: a } = await loadAnswer(s, Object.fromEntries(u.searchParams));
      const l = a.latest;
      if (!l || l.ongoing) return null; // a drought needs a last time, and not one still going
      const days = Math.floor((now.getTime() - Date.parse(l.end)) / DAY);
      if (days < MIN_DAYS) return null;
      return {
        href, headline: headline(a.question), days, lastDate: l.end,
        occurrences: [l, a.previous, ...a.earlier].filter((o) => o !== null).map((o) => ({ start: o.start, end: o.end })),
      } satisfies Drought;
    }),
  );
  // one failing question never takes the hero down
  const items = settled
    .flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []))
    .sort((x, y) => y.days - x.days)
    .slice(0, 8);
  return { now: now.getTime(), items }; // the same "now" the days were counted from, for the barcode
}
