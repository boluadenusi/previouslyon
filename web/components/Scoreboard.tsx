import type { MatchSummary } from "@previouslyon/engine/types";
import type { Stamp } from "@/lib/stamp";

/** Split-flap characters; groups are separated by a gap ("12" "SEP"). Purely visual: `label` is what's read out. */
export function Flaps({ groups, label, delayMs = 0, size = "text-5xl sm:text-6xl" }: { groups: string[]; label: string; delayMs?: number; size?: string }) {
  let i = 0;
  return (
    <span role="img" aria-label={label} className={`inline-flex flex-wrap gap-x-3 gap-y-2 [perspective:400px] ${size}`}>
      {groups.map((g, gi) => (
        <span key={gi} className="inline-flex gap-1" aria-hidden="true">
          {[...g].map((ch, ci) => (
            <span key={ci} className="flap" style={{ animationDelay: `${delayMs + 70 * i++}ms` }}>{ch}</span>
          ))}
        </span>
      ))}
    </span>
  );
}

const SQ: Record<NonNullable<MatchSummary["result"]>, string> = {
  W: "bg-win text-bg", D: "bg-line text-text", L: "bg-loss text-bg",
};

/** One square per game in the run, then an outlined square for the game that ended it. */
export function FormStrip({ matches, endedBy, delayMs = 0 }: { matches: MatchSummary[]; endedBy: MatchSummary | null; delayMs?: number }) {
  const letters = matches.map((m) => m.result ?? "?");
  const label = `${letters.join(" ")}${endedBy?.result ? `, then ${endedBy.result}` : ""}`;
  const step = Math.min(60, 1200 / Math.max(1, matches.length)); // long runs fill faster
  return (
    <ol aria-label={label} className="flex flex-wrap gap-1">
      {matches.map((m, i) => (
        <li key={m.id} aria-hidden="true" title={`${m.home} ${m.homeScore}–${m.awayScore} ${m.away}`}
            className={`form-sq grid size-6 place-items-center rounded-xs font-display text-xs ${m.result ? SQ[m.result] : "bg-line"}`}
            style={{ animationDelay: `${delayMs + step * i}ms` }}>
          {m.result ?? "·"}
        </li>
      ))}
      {endedBy?.result && (
        <li aria-hidden="true" title={`ended by ${endedBy.home} ${endedBy.homeScore}–${endedBy.awayScore} ${endedBy.away}`}
            className="form-sq ms-1 grid size-6 place-items-center rounded-xs border-2 border-dashed border-muted font-display text-xs text-muted"
            style={{ animationDelay: `${delayMs + step * matches.length + 120}ms` }}>
          {endedBy.result}
        </li>
      )}
    </ol>
  );
}

/** Small form strip from a results string ("WWDWW"), for cards. Shows the last `max` games. */
export function MiniForm({ form, max = 12 }: { form: string; max?: number }) {
  const shown = form.slice(-max);
  return (
    <span aria-label={`form: ${[...form].join(" ")}`} className="inline-flex flex-wrap items-center gap-0.5">
      {form.length > max && <span aria-hidden="true" className="mr-1 text-xs text-muted">+{form.length - max}</span>}
      {[...shown].map((r, i) => (
        <span key={i} aria-hidden="true"
              className={`form-sq grid size-5 place-items-center rounded-xs font-display text-xs ${SQ[r as "W" | "D" | "L"] ?? "bg-line"}`}
              style={{ animationDelay: `${40 * i}ms` }}>
          {r}
        </span>
      ))}
    </span>
  );
}

const TONE: Record<Stamp["tone"], string> = {
  accent: "border-accent text-accent",
  filled: "border-accent bg-accent text-on-accent",
  win: "border-win text-win",
};

export function StampMark({ stamp, tilt = -8, delayMs = 0, small = false }: { stamp: Stamp; tilt?: number; delayMs?: number; small?: boolean }) {
  const size = small ? "max-w-28 px-1.5 py-0.5 text-xs" : "max-w-[9rem] px-2.5 py-1 text-sm";
  return (
    <span className={`stamp inline-block border-2 text-center font-display leading-tight tracking-wider uppercase ${size} ${TONE[stamp.tone]}`}
          style={{ "--tilt": `${tilt}deg`, animationDelay: `${delayMs}ms` } as React.CSSProperties}>
      {stamp.text}
    </span>
  );
}
