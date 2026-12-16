// "Just happened" feed + ongoing streaks. Run after each matchday update:
//   npm run feed -w web            (matches from the last 8 days)
//   npm run feed -w web -- 30      (last 30 days)
// Safe to re-run: feed items are unique per (question, date) and streaks are replaced.
import { ask, closeDb, db } from "@previouslyon/engine";
import type { Answer, Ask } from "@previouslyon/engine/types";
import { answerPath } from "../lib/askParams.ts";

const NEWSWORTHY_DAYS = 365;
const DAY = 86_400_000;

interface TeamRow { match_id: string; kickoff: Date; team_id: number; coach_id: number | null;
                    goals_for: number; goals_against: number; result: "W" | "D" | "L" }
interface PlayerRow { match_id: string; kickoff: Date; player_id: number; goals: number; assists: number }

/** Which questions a club's result could have made news for (default numbers from the scenario). */
function clubChecks(t: TeamRow): [string, Record<string, number>][] {
  const c = { club: t.team_id };
  const out: [string, Record<string, number>][] = [];
  if (t.result === "W") out.push(["club_won_run", { ...c, n: 5 }]);
  if (t.result !== "L") out.push(["club_unbeaten_run", { ...c, n: 10 }]);
  if (t.result === "L") out.push(["club_lost_run", { ...c, n: 3 }]);
  if (t.result !== "W") out.push(["club_winless_run", { ...c, n: 5 }]);
  if (t.goals_for >= 5) out.push(["club_scored_n", { ...c, n: 5 }]);
  if (t.goals_against >= 4) out.push(["club_conceded_n", { ...c, n: 4 }]);
  if (t.goals_for - t.goals_against >= 4) out.push(["club_won_by_n", { ...c, n: 4 }]);
  if (t.goals_against - t.goals_for >= 3) out.push(["club_lost_by_n", { ...c, n: 3 }]);
  if (t.goals_against === 0) out.push(["club_clean_sheet_run", { ...c, n: 4 }]);
  if (t.result === "W" && t.coach_id) out.push(["manager_won_run", { coach: t.coach_id, n: 5 }]);
  return out;
}

function playerChecks(p: PlayerRow): [string, Record<string, number>][] {
  const out: [string, Record<string, number>][] = [];
  if (p.goals >= 1) out.push(["player_scored_run", { player: p.player_id, n: 5 }]);
  if (p.goals >= 3) out.push(["player_scored_n", { player: p.player_id, n: 3 }]);
  if (p.goals + p.assists >= 4) out.push(["player_contributions_n", { player: p.player_id, n: 4 }]);
  return out;
}

const monthYear = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const headline = (a: Answer) => a.question.replace(/^last time\s+/i, "");

/** News = the latest occurrence ends on this match, a run only on the game it reached N, and nothing for a year before. */
function isNews(a: Answer, q: Ask, kickoff: Date): string | null {
  const l = a.latest;
  if (!l || Date.parse(l.end) !== kickoff.getTime()) return null;
  const n = q.inputs.n;
  if (l.length > 1 && n !== undefined && l.length !== n) return null;
  if (!a.previous) {
    // A club/player new to our data has no history yet, so "first time" there isn't news.
    const from = a.coverageFrom ? Date.parse(`1 ${a.coverageFrom}`) : NaN;
    if (!Number.isNaN(from) && (kickoff.getTime() - from) / DAY < NEWSWORTHY_DAYS) return null;
    return `first time since at least ${a.coverageFrom ?? "2016"}`;
  }
  if ((Date.parse(l.end) - Date.parse(a.previous.end)) / DAY < NEWSWORTHY_DAYS) return null;
  return `first time since ${monthYear(a.previous.end)}`;
}

async function feed(days: number) {
  const pool = db();
  const since = new Date(Date.now() - days * DAY);
  const teams = (await pool.query<TeamRow>(
    `SELECT match_id, kickoff, team_id, coach_id, goals_for, goals_against, result FROM team_matches WHERE kickoff >= $1`, [since])).rows;
  const players = (await pool.query<PlayerRow>(
    `SELECT match_id, kickoff, player_id, goals, assists FROM player_matches WHERE kickoff >= $1 AND (goals > 0 OR assists > 0)`, [since])).rows;

  const checks = [
    ...teams.flatMap((t) => clubChecks(t).map(([id, inputs]) => ({ id, inputs, match: t.match_id, kickoff: t.kickoff }))),
    ...players.flatMap((p) => playerChecks(p).map(([id, inputs]) => ({ id, inputs, match: p.match_id, kickoff: p.kickoff }))),
  ];
  let added = 0;
  for (const c of checks) {
    const q: Ask = { scenarioId: c.id, inputs: c.inputs };
    const a = await ask(q);
    const detail = isNews(a, q, c.kickoff);
    if (!detail) continue;
    const r = await pool.query(
      `INSERT INTO feed_items (match_id, happened_on, headline, detail, href) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (href, happened_on) DO NOTHING`,
      [c.match, c.kickoff, headline(a), detail, answerPath(q)]);
    added += r.rowCount ?? 0;
  }
  console.log(`feed: ${teams.length} club results, ${players.length} player games, ${checks.length} checks, ${added} new items`);
}

const STREAKS: [string, number][] = [["club_won_run", 5], ["club_unbeaten_run", 10], ["club_winless_run", 6], ["club_lost_run", 4]];

/** Ongoing runs for every club in one of our leagues this season. */
async function streaks() {
  const pool = db();
  const clubs = (await pool.query<{ team_id: number }>(
    `SELECT DISTINCT tm.team_id FROM team_matches tm JOIN matches m ON m.id = tm.match_id JOIN competitions c ON c.id = tm.competition_id
     WHERE c.kind = 'league' AND m.season = (SELECT max(season) FROM matches)`)).rows;
  const rows: [string, string, number, string, string][] = [];
  for (const { team_id } of clubs) {
    for (const [id, n] of STREAKS) {
      const q: Ask = { scenarioId: id, inputs: { club: team_id, n } };
      const a = await ask(q);
      if (a.status === "ongoing" && a.latest) {
        const label = { club_won_run: "wins in a row", club_unbeaten_run: "unbeaten", club_winless_run: "without a win", club_lost_run: "defeats in a row" }[id];
        rows.push([answerPath(q), `${a.latest.entity.name}: ${a.latest.length} ${label}`, a.latest.length, a.latest.start,
                   a.latest.matches.map((m) => m.result ?? "D").join("")]);
      }
    }
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM streaks");
    for (const r of rows) await client.query("INSERT INTO streaks (href, headline, length, since, form) VALUES ($1, $2, $3, $4, $5)", r);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  console.log(`streaks: ${clubs.length} clubs, ${rows.length} ongoing`);
}

const days = Number(process.argv[2] ?? 8);
if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error("days must be 1-365");
try {
  await feed(days);
  await streaks();
} finally {
  await closeDb();
}
