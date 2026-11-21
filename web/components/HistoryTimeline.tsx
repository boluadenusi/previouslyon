"use client";
import { useState } from "react";
import type { Occurrence } from "@previouslyon/engine/types";
import { NumberTicker } from "./motion/number-ticker";
import { Timeline, type TimelineEvent } from "./motion/timeline";
import { MiniForm } from "./Scoreboard";
import { PitchMark } from "./PitchMark";

const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const DAY = 86_400_000;

/** Every occurrence we have, oldest to newest, opening on the latest (beUI Timeline). */
export function HistoryTimeline({ occurrences, valueLabel, coverageFrom }: {
  occurrences: Occurrence[]; valueLabel: string | null; coverageFrom: string | null;
}) {
  const sorted = [...occurrences].sort((a, b) => Date.parse(a.end) - Date.parse(b.end));
  const idOf = (o: Occurrence) => `${o.end}-${o.entity.id}`;
  const [focused, setFocused] = useState(() => idOf(sorted.at(-1)!));
  const events: TimelineEvent[] = sorted.map((o) => {
    const m = o.matches.at(-1);
    return {
      id: idOf(o),
      date: o.end,
      title: o.length > 1 ? `${o.length} games` : o.value != null && valueLabel ? `${o.value} ${valueLabel}` : o.entity.name,
      media: (
        <div className="relative grid size-full place-items-center p-2 text-center">
          <PitchMark shape="box" corner="bottom-center" size={104} opacity={0.12} />
          {o.length > 1 ? (
            <MiniForm form={o.matches.map((x) => x.result ?? "D").join("")} max={10} />
          ) : m ? (
            <span className="font-display text-lg uppercase">
              {m.home} <span className="tabular text-accent">{m.homeScore}–{m.awayScore}</span> {m.away}
            </span>
          ) : null}
        </div>
      ),
      // the year sits above the card and moves with it, so it never bunches up
      above: <span className="tabular font-display text-5xl leading-none text-accent">{new Date(o.end).getUTCFullYear()}</span>,
      meta: o.length > 1 ? <span>{fmt.format(new Date(o.start))} to {fmt.format(new Date(o.end))}</span> : <span>{o.entity.name}</span>,
    };
  });
  if (events.length < 2) return null;

  // The centre line is a measuring needle: how long since the one before the centred card.
  const i = Math.max(0, sorted.findIndex((o) => idOf(o) === focused));
  const before = i > 0 ? sorted[i - 1] : null;
  const gap = before ? Math.round((Date.parse(sorted[i]!.end) - Date.parse(before.end)) / DAY) : null;

  return (
    <div className="relative">
    <Timeline
      events={events}
      value={focused}
      onValueChange={setFocused}
      itemWidth={240}
      height={420} // room for the year above the centred card (card + year needs ~172px above the midline, plus the top fade)
      years={false} // background year numerals bunch up where off-centre cards are squeezed; each card shows its own date
      ruler // tick "dials" in the gaps between cards
      cables={false} // no spokes to each card: only the centre backbone line stays
      aria-label="every time it happened"
      formatDate={(d) => fmt.format(d)}
    />
      {/* the label rides the centre line, under the cards (the year sits above them) */}
      <p aria-live="polite"
         className="pointer-events-none absolute start-1/2 z-[200] -translate-x-1/2 whitespace-nowrap rounded-sm border border-accent bg-bg px-3 py-1 font-display text-sm tracking-wide uppercase [inset-block-end:2.5rem]">
        {gap != null && before ? (
          <>
            <span className="text-accent"><NumberTicker value={gap} locale="en-GB" startOnView={false} /></span>
            {gap === 1 ? " day" : " days"} since {monthYear.format(new Date(before.end))}
          </>
        ) : (
          // the engine returns at most 12: with 12, older ones may exist, so don't claim "first"
          occurrences.length < 12 ? <>the first since at least {coverageFrom ?? "Aug 2016"}</> : <>the oldest shown here</>
        )}
      </p>
    </div>
  );
}
