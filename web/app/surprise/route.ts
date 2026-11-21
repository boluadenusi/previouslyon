import { db } from "@previouslyon/engine";
import { EXAMPLES } from "@/lib/examples";

export const dynamic = "force-dynamic"; // a new pick every time

/** "Surprise me": a random answer from the feed, the live streaks or the hand-picked examples. */
export async function GET(req: Request) {
  const { rows } = await db().query<{ href: string }>(
    `(SELECT href FROM feed_items ORDER BY happened_on DESC LIMIT 30) UNION (SELECT href FROM streaks)`);
  const pool = [...rows.map((r) => r.href), ...EXAMPLES.map((e) => e.href)];
  const pick = pool[Math.floor(Math.random() * pool.length)] ?? "/";
  return Response.redirect(new URL(pick, req.url), 307);
}
