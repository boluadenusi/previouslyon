import type { MatchSummary } from "@previouslyon/engine/types";
import { fmtDate } from "@/lib/format";

function Side({ name, highlight }: { name: string; highlight?: string }) {
  return name === highlight ? <strong className="font-semibold text-text">{name}</strong> : <span>{name}</span>;
}

export function MatchRow({ m, highlight }: { m: MatchSummary; highlight?: string }) {
  const extra = m.decidedBy === "penalties" ? ` (${m.homePens}–${m.awayPens} pens)` : m.decidedBy === "extra_time" ? " aet" : "";
  return (
    <li className="grid grid-cols-[6.5rem_1fr] gap-x-3 py-2">
      <span className="tabular text-sm text-muted">{fmtDate(m.kickoff)}</span>
      <span className="min-w-0">
        <span className="block text-muted">
          <Side name={m.home} highlight={highlight} />{" "}
          <span className="tabular font-display text-text">{m.homeScore}–{m.awayScore}</span>{" "}
          <Side name={m.away} highlight={highlight} />
          <span className="text-sm">{extra}</span>
        </span>
        <span className="block text-xs uppercase tracking-wide text-muted/80">{m.competition}</span>
      </span>
    </li>
  );
}

/** Short runs open; long ones (a 94-game streak) start folded behind a summary. */
export function MatchList({ matches, highlight }: { matches: MatchSummary[]; highlight?: string }) {
  const rows = (
    <ol className="divide-y divide-line">
      {matches.map((m) => <MatchRow key={m.id} m={m} highlight={highlight} />)}
    </ol>
  );
  if (matches.length <= 6) return rows;
  return (
    <details className="group">
      <summary className="cursor-pointer py-2 text-sm text-accent">
        <span className="group-open:hidden">Show all {matches.length} games</span>
        <span className="hidden group-open:inline">Hide games</span>
      </summary>
      {rows}
    </details>
  );
}
