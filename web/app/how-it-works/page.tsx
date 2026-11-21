import type { Metadata } from "next";
import Link from "next/link";
import { search } from "@previouslyon/engine";
import { RunDemo } from "@/components/RunDemo";
import { PitchMark } from "@/components/PitchMark";

export const metadata: Metadata = {
  title: "How it works",
  description: "How Previously On answers “when was the last time…”: every match since August 2016, checked game by game.",
};
export const revalidate = 3600;

const STEPS = [
  { n: "01", title: "Ask", body: "Pick a club, player, manager or league, then a question. Fill in the blanks: who, and how many." },
  { n: "02", title: "We check every game", body: "Each answer comes from every match we hold since August 2016, read in order, game by game. Nothing is estimated." },
  { n: "03", title: "Get the last time, and every time", body: "The date and the matches, how long ago it was, the time before, and a timeline of every time since 2016." },
];

const RULES: { q: string; a: string }[] = [
  { q: "What if it hasn't happened?",
    a: "Our data starts in August 2016, so we can't say it never happened. The answer reads “not since at least Aug 2016”, along with the closest it came." },
  { q: "When is a run “happening now”?",
    a: "When the run includes the club's or player's most recent game, and that game was within the last 45 days. A club that's been relegated out of our leagues doesn't keep an old run alive." },
  { q: "Do runs carry over seasons?",
    a: "Yes, from one season into the next. But a run never jumps over a season we don't have, such as the years a club spent in a lower league." },
  { q: "A player has left the club. Do their games still count?",
    a: "Yes. For club questions about players, a player's games count while they were at that club, even if they've left since." },
  { q: "What about comebacks and late winners?",
    a: "Those use the order of the goals. If a match's goal list doesn't add up to the final score (it's happened once in 22,000 games), that match is left out rather than guessed." },
  { q: "Does stoppage time count?",
    a: "Yes. A 45+3' goal is 48 minutes of play, and the second half starts after the first half's added time, taken from the board where FotMob reports it." },
  { q: "How fresh is it?",
    a: "New matches are added after each matchday. An answer you've just seen can take up to an hour to change." },
];

export default async function HowItWorksPage() {
  const competitions = await search("competition", "", 50).catch(() => []);

  return (
    <div className="space-y-16 pbs-8">
      <header className="relative max-w-[680px] space-y-4">
        <p className="font-display text-sm tracking-[0.25em] text-accent uppercase">● how it works</p>
        <h1 className="font-display text-4xl uppercase lg:text-6xl">
          Every game since 2016.<br /><span className="text-accent">Read in order.</span>
        </h1>
        <p className="text-lg text-muted">
          Previously On answers one kind of question: when was the last time it happened? Here&apos;s how an answer is made.
        </p>
      </header>

      <ol className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
        {STEPS.map((s) => (
          <li key={s.n} className="relative overflow-clip rounded-sm border border-line bg-surface p-5">
            <PitchMark shape="corner" corner="bottom-right" size={110} opacity={0.12} />
            <p className="tabular font-display text-5xl text-accent">{s.n}</p>
            <h2 className="mbs-3 font-display text-2xl uppercase">{s.title}</h2>
            <p className="mbs-2 text-muted">{s.body}</p>
          </li>
        ))}
      </ol>

      <section aria-labelledby="try" className="space-y-4">
        <h2 id="try" className="font-display text-3xl uppercase">Try it</h2>
        <p className="max-w-[680px] text-muted">
          This is the rule behind every &ldquo;in a row&rdquo; question, on 12 made-up games. Tap a game to change its result,
          or change the number, and watch the answer move.
        </p>
        <RunDemo />
      </section>

      <section aria-labelledby="rules" className="space-y-4">
        <h2 id="rules" className="font-display text-3xl uppercase">The rules we follow</h2>
        <div className="divide-y divide-line border-y border-line">
          {RULES.map((r) => (
            <details key={r.q} className="group py-3">
              <summary className="flex cursor-pointer items-center justify-between gap-4 font-display text-lg uppercase">
                {r.q}
                <span aria-hidden="true" className="text-accent transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mbs-2 max-w-[680px] text-muted">{r.a}</p>
            </details>
          ))}
        </div>
      </section>

      {competitions.length > 0 && (
        <section aria-labelledby="coverage" className="space-y-4">
          <h2 id="coverage" className="font-display text-3xl uppercase">What&apos;s covered</h2>
          <p className="max-w-[680px] text-muted">
            The top five leagues, their domestic cups and the three European club competitions, from August 2016 to today.
          </p>
          <ul className="flex flex-wrap gap-2">
            {competitions.map((c) => (
              <li key={c.id} className="rounded-sm border border-line px-3 py-1.5 font-display text-sm tracking-wide uppercase">{c.name}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-wrap items-center gap-3 border-bs border-line pbs-8">
        <Link href="/" className="press rounded-sm bg-accent px-6 py-2 font-display text-base font-semibold tracking-wide text-on-accent uppercase hover:brightness-110">
          Ask a question
        </Link>
        <Link href="/suggest" className="press rounded-sm border border-line px-6 py-2 font-display text-base font-semibold tracking-wide uppercase hover:border-muted">
          Suggest one
        </Link>
      </section>
    </div>
  );
}
