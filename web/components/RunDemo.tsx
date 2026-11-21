"use client";
import { useState } from "react";
import { latestRun, NEXT, type Result } from "@/lib/runDemo";
import { plural } from "@/lib/format";
import { NumberStepper } from "./NumberStepper";

const START: Result[] = [..."WWWWDLWWWLDW"] as Result[];
const COLOUR: Record<Result, string> = { W: "bg-win text-bg", D: "bg-line text-text", L: "bg-loss text-bg" };
const WORD: Record<Result, string> = { W: "win", D: "draw", L: "loss" };

/** Tap the results, change N, and watch "the last time they won N in a row" move. Same rule as the real engine. */
export function RunDemo() {
  const [results, setResults] = useState(START);
  const [n, setN] = useState(3);
  const a = latestRun(results, n);
  const inRun = (i: number) => a.run !== null && i >= a.run.start && i <= a.run.end;

  return (
    <div className="space-y-5 rounded-sm border border-line bg-surface p-4 lg:p-6">
      <div className="font-display text-2xl uppercase lg:text-3xl">
        Last time they won <NumberStepper label="games in a row" min={2} max={8} value={n} onChange={setN} /> in a row?
      </div>

      <div>
        <p className="mbe-2 font-display text-xs tracking-widest text-muted uppercase">
          12 games, oldest first · tap one to change it
        </p>
        <ol className="flex flex-wrap gap-1.5">
          {results.map((r, i) => (
            <li key={i}>
              <button type="button"
                      aria-label={`game ${i + 1}: ${WORD[r]}${inRun(i) ? ", part of the run" : ""}. Change to ${WORD[NEXT[r]]}`}
                      onClick={() => setResults((rs) => rs.map((x, j) => (j === i ? NEXT[x] : x)))}
                      className={`demo-sq press grid size-10 place-items-center rounded-xs font-display text-base ${COLOUR[r]}`}
                      data-run={inRun(i) || undefined}>
                {r}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <p aria-live="polite" className="border-bs border-line pbs-4 text-lg">
        {!a.run ? (
          <>Not in these 12 games. On the real site that reads <span className="text-accent">&ldquo;not since at least Aug 2016&rdquo;</span>, because our data starts there.</>
        ) : a.ongoing ? (
          <>It&apos;s happening now: <span className="text-accent">{plural(a.run.end - a.run.start + 1, "win")}</span> in a row and counting, from game {a.run.start + 1}.</>
        ) : (
          <>Games {a.run.start + 1}–{a.run.end + 1}: <span className="text-accent">{plural(a.run.end - a.run.start + 1, "win")}</span> in a row,
            {" "}{plural(a.gamesSince, "game")} ago. A longer run counts too: {n} in a row means at least {n}.</>
        )}
      </p>
    </div>
  );
}
