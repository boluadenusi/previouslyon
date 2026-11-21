import Link from "next/link";
import { db } from "@previouslyon/engine";
import { Marquee } from "./motion/marquee";

interface Item { href: string; text: string; tag: string }

/** TV-style ticker under the header: what just happened and who's on a run (beUI Marquee). */
export async function NewsTicker() {
  let items: Item[] = [];
  try {
    const pool = db();
    const [feed, streaks] = await Promise.all([
      pool.query<{ href: string; headline: string; detail: string }>(
        "SELECT href, headline, detail FROM feed_items ORDER BY happened_on DESC, id DESC LIMIT 8"),
      pool.query<{ href: string; headline: string }>("SELECT href, headline FROM streaks ORDER BY length DESC LIMIT 6"),
    ]);
    items = [
      ...feed.rows.map((f) => ({ href: f.href, text: f.headline, tag: f.detail.replace(/^first time /, "first ") })),
      ...streaks.rows.map((s) => ({ href: s.href, text: s.headline, tag: "still going" })),
    ];
  } catch {
    return <div className="breakout" />; // decoration only: never take a page down with it (empty keeps the grid rows stable)
  }
  if (items.length === 0) return <div className="breakout" />;
  return (
    <div className="breakout mbs-3 min-w-0 overflow-clip" role="region" aria-label="latest">
      <Marquee speed={60} gap="2.5rem" className="py-2">
        {items.map((it) => (
          <Link key={it.href + it.tag} href={it.href}
                className="flex items-center gap-2 whitespace-nowrap font-display text-sm tracking-wide uppercase hover:text-accent">
            <span>{it.text}</span>
            <span className="text-accent">· {it.tag}</span>
          </Link>
        ))}
      </Marquee>
    </div>
  );
}
