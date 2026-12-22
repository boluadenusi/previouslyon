import Link from "next/link";
import { db, search } from "@previouslyon/engine";
import { AskBox } from "@/components/AskBox";
import { Builder, type BuilderInitial } from "@/components/Builder";
import { DroughtBoard } from "@/components/DroughtBoard";
import { MiniForm } from "@/components/Scoreboard";
import { findScenario } from "@/lib/answers";
import { askFromParams } from "@/lib/askParams";
import { builderInitial } from "@/lib/builderInitial";
import { loadDroughts } from "@/lib/droughts";
import { EXAMPLES } from "@/lib/examples";
import { cap, fmtDate } from "@/lib/format";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Old "change question" links come back here as /?s=<scenario>&<its params>: rebuild the builder state. */
async function initialFrom(params: Record<string, string | string[] | undefined>): Promise<BuilderInitial | undefined> {
  const s = typeof params.s === "string" ? findScenario(params.s) : undefined;
  if (!s) return undefined;
  try {
    return await builderInitial(s, askFromParams(s, params));
  } catch {
    return undefined; // bad link: start fresh
  }
}

interface FeedRow { href: string; headline: string; detail: string; happened_on: Date }
interface StreakRow { href: string; headline: string; since: Date; form: string }

function Shelf({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mbe-4 font-display text-2xl uppercase">{title}</h2>
      {children}
    </section>
  );
}

export default async function Home({ searchParams }: Props) {
  const pool = db();
  const [competitions, initial, feed, streaks, droughts] = await Promise.all([
    search("competition", "", 50),
    initialFrom(await searchParams),
    pool.query<FeedRow>("SELECT href, headline, detail, happened_on FROM feed_items ORDER BY happened_on DESC, id DESC LIMIT 12"),
    pool.query<StreakRow>("SELECT href, headline, since, form FROM streaks ORDER BY length DESC, since LIMIT 8"),
    loadDroughts(),
  ]);
  const rest = feed.rows;

  return (
    <div className="space-y-16 pbs-8">
      {droughts.items.length > 0 && <DroughtBoard items={droughts.items} now={droughts.now} />}

      <div className="with-sidebar">
        <section className="main space-y-6">
          <div className="space-y-3">
            <h1 className="max-w-[680px] font-display text-5xl uppercase lg:text-6xl">
              Every streak ends.<br /><span className="text-accent">Find out when.</span>
            </h1>
            <p className="max-w-[680px] text-lg text-muted">
              Ask about any club, player, manager or league in the top five, their cups and Europe.
              We go back through every game since August 2016.
            </p>
          </div>
          <AskBox />
          <h2 className="font-display text-2xl uppercase">or pick a question</h2>
          <Builder key={JSON.stringify(initial ?? null)} competitions={competitions} initial={initial} />
        </section>

        <aside className="side sticky-side space-y-6" aria-label="right now">
          {streaks.rows.length > 0 && (
            <Shelf title="on a run right now">
              <ul className="grid gap-2">
                {streaks.rows.slice(0, 5).map((s) => (
                  <li key={s.href}>
                    <Link href={s.href} className="press relative block rounded-sm border border-line bg-surface px-3 py-3 hover:border-muted">
                      <span className="block font-display text-lg uppercase">{s.headline}</span>
                      <span className="mbs-2 block"><MiniForm form={s.form} /></span>
                      <span className="mbs-1 block text-sm text-muted">Since {fmtDate(s.since.toISOString())}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Shelf>
          )}
        </aside>
      </div>

      {rest.length > 0 && (
        <Shelf title="also just happened">
          <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,18rem),1fr))]">
            {rest.map((f) => (
              <li key={f.href + f.happened_on.toISOString()}>
                <Link href={f.href} className="press flex h-full flex-col justify-between gap-3 rounded-sm border border-line p-4 hover:border-muted">
                  <span className="font-display text-lg uppercase">{f.headline}</span>
                  <span className="flex items-center justify-between gap-3">
                    <span className="tabular text-sm text-muted">{fmtDate(f.happened_on.toISOString())}</span>
                    <span className="text-sm text-accent">{cap(f.detail)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Shelf>
      )}

      <Shelf title="try one">
        <ul className="flex flex-wrap gap-2">
          {EXAMPLES.map((e) => (
            <li key={e.href}>
              <Link href={e.href} className="press block rounded-sm border border-line px-3 py-2 text-sm hover:border-accent hover:text-accent">
                Last time {e.text}?
              </Link>
            </li>
          ))}
        </ul>
      </Shelf>
    </div>
  );
}
