import Link from "next/link";
import type { MatchSummary, Occurrence } from "@previouslyon/engine/types";
import type { AnswerExtras, QuestionLink } from "@/lib/answerExtras";
import type { Loaded } from "@/lib/answers";
import { ago, daysSince, fmtDate, plural } from "@/lib/format";
import { stampFor } from "@/lib/stamp";
import { MatchList, MatchRow } from "./MatchList";
import { Flaps, FormStrip, StampMark } from "./Scoreboard";
import { ShareButton } from "./ShareButton";
import { PitchMark } from "./PitchMark";
import { HistoryTimeline } from "./HistoryTimeline";
import { NumberTicker } from "./motion/number-ticker";
import { Builder, type BuilderInitial, type Competition } from "./Builder";

const monthYear = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const dayMonth = (iso: string): string[] => {
  const d = new Date(iso);
  return [String(d.getUTCDate()).padStart(2, "0"), d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).slice(0, 3).toUpperCase()];
};

function span(o: Occurrence): string {
  return o.length > 1 ? `${plural(o.length, "game")}, ${fmtDate(o.start)} – ${fmtDate(o.end)}` : fmtDate(o.end);
}

function valueText(o: Occurrence, label: string | null): string | null {
  return o.value != null && label ? `${o.value} ${label}` : null;
}

/** One-line summary used for "before that", "earlier" and the close result. */
function OccurrenceLine({ o, label }: { o: Occurrence; label: string | null }) {
  const v = valueText(o, label);
  return (
    <div>
      <p><span className="tabular">{span(o)}</span>{v && <span className="text-muted"> · {v}</span>}</p>
      {o.length === 1 && o.matches[0] && <ol><MatchRow m={o.matches[0]} highlight={o.entity.name} /></ol>}
      <p className="text-sm text-muted">{o.entity.name}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-bs border-line pbs-4">
      <h2 className="mbe-2 font-display text-sm tracking-widest text-muted uppercase">{title}</h2>
      {children}
    </section>
  );
}

/** "lost 0–3 at Brighton" from the side of `team` (falls back to the plain score for players/managers). */
function fromSide(m: MatchSummary, team: string): string {
  const home = m.home === team, away = m.away === team;
  const word = { W: "won", D: "drew", L: "lost" }[m.result ?? "D"];
  if (!home && !away) return `${word} ${m.homeScore}–${m.awayScore}, ${m.home} v ${m.away}`;
  const [us, them] = home ? [m.homeScore, m.awayScore] : [m.awayScore, m.homeScore];
  return `${word} ${us}–${them} ${home ? "v" : "at"} ${home ? m.away : m.home}`;
}

function QuestionLinks({ links }: { links: QuestionLink[] }) {
  return (
    <ul className="grid gap-2">
      {links.map((q) => (
        <li key={q.href}>
          <Link href={q.href} className="press block rounded-sm border border-line px-3 py-2 text-sm hover:border-accent hover:text-accent">
            {q.text}?
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="font-display text-xs tracking-widest text-muted uppercase">{label}</dt>
      <dd className="tabular text-right font-display text-lg uppercase">{value}</dd>
    </>
  );
}

export function AnswerView({ loaded, initial, competitions, extras }: {
  loaded: Loaded; initial: BuilderInitial; competitions: Competition[]; extras: AnswerExtras;
}) {
  const { answer: a, ask, valueLabel, scenario } = loaded;
  const now = ask.filters?.asOf ?? new Date();
  const latest = a.latest;
  const isRun = scenario.shape === "run";
  const stamp = stampFor(a);
  const formDelay = 450;
  const stampDelay = formDelay + (isRun && latest ? Math.min(1200, 60 * latest.length) : 0) + 250;

  return (
    <div className="space-y-16 pbs-8">
    <article className="with-sidebar">
      <div className="main space-y-6">
      <h1 className="max-w-[680px] font-display text-3xl uppercase lg:text-5xl">{a.question}?</h1>
      {/* change any part of the question here; submitting opens the new answer */}
      <details className="group rounded-sm border border-line px-3 py-2 open:pbe-4">
        <summary className="cursor-pointer font-display text-sm font-semibold tracking-wide uppercase">
          Change the question
        </summary>
        <div className="mbs-4"><Builder key={a.question} competitions={competitions} initial={initial} /></div>
      </details>

      <section aria-label="answer" className="relative space-y-4 overflow-clip rounded-sm border border-line bg-surface p-4 lg:p-6">
        <PitchMark shape="centre" corner="top-right" opacity={0.12} />
        <div className="absolute inset-bs-4 end-3 lg:inset-bs-6 lg:end-6"><StampMark stamp={stamp} delayMs={stampDelay} /></div>

        {/* pe-[10.5rem]: room for the stamp (max-w 9rem, tilted, inset end-3/6) so the flaps wrap instead of sliding under it */}
        {!latest ? (
          <div className="pe-[10.5rem]">
            <p className="mbe-2 font-display text-xs tracking-widest text-muted uppercase">hasn&apos;t happened since at least</p>
            <Flaps groups={(a.coverageFrom ?? "Aug 2016").toUpperCase().split(" ")} label={`not since at least ${a.coverageFrom ?? "2016"}`} />
            <p className="mbs-3 text-muted">Not in any game we have.</p>
          </div>
        ) : latest.ongoing ? (
          <div className="pe-[10.5rem]">
            <Flaps groups={[String(latest.length)]} label={`${latest.length} games and counting`} />
            <p className="mbs-2 font-display tracking-wide text-muted uppercase">games and counting · since {fmtDate(latest.start)}</p>
          </div>
        ) : (
          <div className="pe-[10.5rem]">
            <Flaps groups={dayMonth(latest.end)} label={fmtDate(latest.end)} />
            <p className="mbs-2 font-display tracking-wide text-muted uppercase">
              {new Date(latest.end).getUTCFullYear()} · {ago(daysSince(latest.end, now))}
            </p>
          </div>
        )}

        {latest && (
          <p className="text-lg">
            {latest.entity.name}
            {valueText(latest, valueLabel) && <span className="text-muted"> · {valueText(latest, valueLabel)}</span>}
          </p>
        )}

        {isRun && latest && (
          <div>
            <p className="mbe-2 font-display text-xs tracking-widest text-muted uppercase">
              the run · {plural(latest.length, "game")}{latest.endedBy && " · then"}
            </p>
            <FormStrip matches={latest.matches} endedBy={latest.endedBy} delayMs={formDelay} />
          </div>
        )}

        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2 border-bs border-line pbs-3">
          {a.gapDays != null && (
            <>
              <dt className="font-display text-xs tracking-widest text-muted uppercase">gap</dt>
              <dd className="text-right font-display text-lg uppercase"><NumberTicker value={a.gapDays} locale="en-GB" suffix={a.gapDays === 1 ? " day" : " days"} /></dd>
            </>
          )}
          {a.previous && <Stat label="the one before" value={monthYear(a.previous.end)} />}
          {isRun && a.longest && <Stat label={`longest since ${a.coverageFrom?.match(/\d{4}/)?.[0] ?? "2016"}`} value={plural(a.longest.length, "game")} />}
        </dl>
        {latest?.endedBy && (
          <p className="-mbs-2 text-sm text-muted">
            Ended by: <span className="text-text">{fromSide(latest.endedBy, latest.entity.name)}</span>, {fmtDate(latest.endedBy.kickoff)}
          </p>
        )}

        {latest && (
          <div className="border-bs border-line pbs-1">
            <MatchList matches={latest.matches} highlight={latest.entity.name} />
          </div>
        )}
      </section>
      </div>

      <aside className="side sticky-side space-y-6" aria-label="more about this answer">
      <div className="flex flex-wrap gap-3">
        <ShareButton title={`${a.question}?`} />
      </div>

      {extras.tries.length > 0 && <Section title="try"><QuestionLinks links={extras.tries} /></Section>}
      {extras.h2h && (
        <Section title={`${extras.h2h.club} v ${extras.h2h.opponent} since 2016`}>
          <p className="flex gap-4 font-display text-lg uppercase">
            <Link href={extras.h2h.hrefs.w} className="hover:text-accent"><span className="text-win">W</span> {extras.h2h.w}</Link>
            <Link href={extras.h2h.hrefs.d} className="hover:text-accent"><span className="text-muted">D</span> {extras.h2h.d}</Link>
            <Link href={extras.h2h.hrefs.l} className="hover:text-accent"><span className="text-loss">L</span> {extras.h2h.l}</Link>
          </p>
          <p className="text-sm text-muted">Tap a number for the last time it happened.</p>
        </Section>
      )}

      {a.previous && (
        <Section title="before that"><OccurrenceLine o={a.previous} label={valueLabel} /></Section>
      )}
      {a.close?.latest && (
        <Section title="closest">
          <p className="mbe-1">{a.close.question}?</p>
          <OccurrenceLine o={a.close.latest} label={valueLabel} />
        </Section>
      )}
      {a.dataNote && <p className="text-sm text-muted">Note: {a.dataNote}</p>}
      </aside>
    </article>

    {extras.related.length > 0 && (
      <section aria-label="related questions">
        <h2 className="mbe-4 font-display text-2xl uppercase">related questions</h2>
        <QuestionLinks links={extras.related} />
      </section>
    )}

    {(a.latest && a.previous) && (
      <section aria-label="every time since 2016">
        <h2 className="mbe-4 font-display text-2xl uppercase">every time since {a.coverageFrom?.match(/\d{4}/)?.[0] ?? "2016"}</h2>
        <HistoryTimeline occurrences={[a.latest, a.previous, ...a.earlier]} valueLabel={valueLabel} coverageFrom={a.coverageFrom} />
      </section>
    )}
    </div>
  );
}
