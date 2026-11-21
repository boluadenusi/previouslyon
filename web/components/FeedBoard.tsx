"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Flaps } from "./Scoreboard";
import { TextScramble } from "./motion/text-scramble";

export interface BoardItem { href: string; headline: string; detail: string; date: string }

const dayMonth = (iso: string): string[] => {
  const d = new Date(iso);
  return [String(d.getUTCDate()).padStart(2, "0"), d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).slice(0, 3).toUpperCase()];
};

/** The home page's live board: flips through recent "just happened" items. Pauses on hover/focus. */
export function FeedBoard({ items }: { items: BoardItem[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || items.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % items.length), 5000);
    return () => clearInterval(t);
  }, [paused, items.length]);

  const it = items[i];
  if (!it) return null;
  return (
    <section aria-label="just happened" aria-roledescription="carousel"
             onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
             onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
             className="relative overflow-clip rounded-sm border border-line bg-surface">
      <Link href={it.href} className="block p-4 hover:bg-line/30" aria-live={paused ? "off" : "polite"}>
        <p className="font-display text-xs tracking-widest text-accent uppercase">● just happened</p>
        {/* key on the flaps only: a new item replays the flip, while the headline below stays mounted and scrambles to its new text */}
        <div key={it.href + it.date} className="mbs-3"><Flaps size="text-4xl sm:text-5xl" groups={dayMonth(it.date)} label={new Date(it.date).toDateString()} /></div>
        <TextScramble text={it.headline} className="mbs-3 block whitespace-pre-wrap font-display text-2xl uppercase" />
        <p className="mbs-1 text-accent">{it.detail}</p>
      </Link>
      {items.length > 1 && (
        <div className="flex px-2 pbe-1" role="group" aria-label="choose item">
          {items.map((x, n) => (
            // 24px tall hit area around a 6px bar
            <button key={x.href + x.date} type="button" onClick={() => setI(n)} aria-label={`item ${n + 1}: ${x.headline}`}
                    aria-current={n === i} className="group grid h-6 min-w-6 place-items-center px-1">
              <span className={`block h-1.5 rounded-full transition-[background-color] duration-300 ${n === i ? "w-6 bg-accent" : "w-1.5 bg-line group-hover:bg-muted"}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
