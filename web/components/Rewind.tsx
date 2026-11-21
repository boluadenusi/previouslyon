"use client";
import { useEffect, useState } from "react";

const FIRST = 2016;

/** "Previously on…": the flap board rewinds through the seasons while an answer loads. */
export function Rewind() {
  const now = new Date().getUTCFullYear();
  const [year, setYear] = useState(now);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setYear((y) => (y <= FIRST ? now : y - 1)), 140);
    return () => clearInterval(t);
  }, [now]);

  return (
    <div role="status" aria-label="Loading the answer" className="space-y-6 pbs-8">
      <p className="font-display text-sm tracking-[0.3em] text-accent uppercase">previously on…</p>
      <div aria-hidden="true" className="inline-flex gap-1 text-6xl [perspective:400px]">
        {/* key = year: every step is a fresh flip */}
        {[...String(year)].map((d, i) => <span key={`${year}-${i}`} className="flap">{d}</span>)}
      </div>
      <div aria-hidden="true" className="space-y-3 rounded-sm border border-line bg-surface p-4">
        <div className="h-5 w-2/3 animate-pulse rounded-sm bg-line/60" />
        <div className="flex gap-1">{Array.from({ length: 9 }, (_, i) => <div key={i} className="size-6 animate-pulse rounded-xs bg-line/60" />)}</div>
        <div className="h-4 w-1/2 animate-pulse rounded-sm bg-line/60" />
      </div>
    </div>
  );
}
