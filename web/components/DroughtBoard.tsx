"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { FlapNumber } from "./SplitFlap";
import { TextScramble } from "./motion/text-scramble";
import { Floodlight } from "./Floodlight";

export interface DroughtItem {
  href: string;
  headline: string;
  days: number;
  lastDate: string;
  occurrences: { start: string; end: string }[];
}

const DATA_START = Date.parse("2016-08-01T00:00:00Z");
const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

/**
 * The droughts barcode: Aug 2016 to today, one bar per time it happened (a run is as wide as
 * the run), and the empty stretch since the last one bracketed and labelled.
 */
function Barcode({ item, now }: { item: DroughtItem; now: number }) {
  const span = now - DATA_START;
  const x = (iso: string) => Math.max(0, Math.min(100, ((Date.parse(iso) - DATA_START) / span) * 100));
  const last = x(item.lastDate);
  const years: number[] = [];
  for (let y = 2017; y <= new Date(now).getUTCFullYear(); y++) years.push(y);
  return (
    <figure className="mbs-6">
      <figcaption className="sr-only">
        Every time it happened since August 2016, then {item.days} days without it.
      </figcaption>
      <div aria-hidden="true" className="relative h-16">
        {/* the drought: from the last time to today */}
        <div className="absolute [inset-block:0] border-x-2 border-accent bg-accent/10" style={{ insetInlineStart: `${last}%`, insetInlineEnd: 0 }}>
          <span className="absolute inset-bs-1 start-1/2 -translate-x-1/2 whitespace-nowrap font-display text-xs tracking-widest text-accent uppercase">
            {item.days.toLocaleString("en-GB")} days
          </span>
        </div>
        {item.occurrences.map((o) => {
          const a = x(o.start), b = x(o.end);
          return (
            <span key={o.end} className="absolute [inset-block:0.75rem] rounded-xs bg-text"
                  style={{ insetInlineStart: `${a}%`, inlineSize: `max(3px, ${b - a}%)` }} />
          );
        })}
      </div>
      <div aria-hidden="true" className="relative mbs-1 h-4 border-bs border-line">
        {years.map((y) => (
          <span key={y} className="tabular absolute -translate-x-1/2 pbs-1 font-display text-xs text-muted"
                style={{ insetInlineStart: `${x(`${y}-01-01T00:00:00Z`)}%` }}>
            {String(y).slice(2)}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Home hero: "it has been N days since …" on a 3D split-flap board, cycling the longest current droughts. */
export function DroughtBoard({ items, now }: { items: DroughtItem[]; now: number }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || items.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % items.length), 7000);
    return () => clearInterval(t);
  }, [paused, items.length]);

  const it = items[i];
  if (!it) return null;
  const step = (d: number) => setI((n) => (n + d + items.length) % items.length);

  return (
    <section aria-label="longest droughts right now" aria-roledescription="carousel"
             onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
             onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
             className="relative isolate overflow-clip rounded-md border border-line bg-flap p-5 lg:p-8">
      <Floodlight />
      <p className="font-display text-sm tracking-[0.25em] text-accent uppercase">● it has been</p>

      <Link href={it.href} className="group mbs-4 block" aria-live={paused ? "off" : "polite"}>
        <span className="floodlit block text-[clamp(3.5rem,13vw,9rem)] leading-none">
          <FlapNumber value={it.days} />
        </span>
        <span className="mbs-4 block font-display text-2xl uppercase lg:text-4xl">
          <span className="text-muted">days since </span>
          <TextScramble text={it.headline} className="whitespace-pre-wrap text-text group-hover:text-accent" />
        </span>
        <span className="mbs-2 block text-sm text-muted">
          Last time: {monthYear.format(new Date(it.lastDate))} · see every time →
        </span>
      </Link>

      <Barcode item={it} now={now} />

      {items.length > 1 && (
        <div className="mbs-4 flex items-center gap-3 font-display text-sm tracking-wide text-muted uppercase">
          <button type="button" onClick={() => step(-1)} aria-label="previous drought"
                  className="press grid size-10 place-items-center rounded-sm border border-line hover:border-muted">‹</button>
          <span className="tabular" aria-live="polite">{i + 1} of {items.length}</span>
          <button type="button" onClick={() => step(1)} aria-label="next drought"
                  className="press grid size-10 place-items-center rounded-sm border border-line hover:border-muted">›</button>
        </div>
      )}
    </section>
  );
}
