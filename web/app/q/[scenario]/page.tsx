import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { search } from "@previouslyon/engine";
import { InputError } from "@previouslyon/engine/validate";
import { AnswerView } from "@/components/AnswerView";
import { findScenario, loadAnswer } from "@/lib/answers";
import { answerExtras } from "@/lib/answerExtras";
import { paramsFromAsk } from "@/lib/askParams";
import { builderInitial } from "@/lib/builderInitial";
import { cap, fmtDate } from "@/lib/format";

type Props = {
  params: Promise<{ scenario: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function load(props: Props) {
  const scenario = findScenario((await props.params).scenario);
  if (!scenario) notFound();
  try {
    return { loaded: await loadAnswer(scenario, await props.searchParams) };
  } catch (e) {
    if (e instanceof InputError) return { error: e.message };
    throw e;
  }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const r = await load(props);
  if (!r.loaded) return { title: "Can't answer that" };
  const { answer: a, ask } = r.loaded;
  const description = a.latest
    ? a.status === "ongoing" ? `Happening now: ${a.latest.length} games and counting.` : `${fmtDate(a.latest.end)}.`
    : `Not since at least ${a.coverageFrom ?? "2016"}.`;
  const image = `/api/og/${ask.scenarioId}?${paramsFromAsk(ask)}`;
  return {
    title: `${a.question}?`,
    description,
    openGraph: { title: `${a.question}?`, description, images: [image] },
    twitter: { card: "summary_large_image", title: `${a.question}?`, description, images: [image] },
  };
}

export default async function AnswerPage(props: Props) {
  const r = await load(props);
  if (!r.loaded) {
    return (
      <div className="pbs-8">
        <h1 className="font-display text-3xl uppercase">can&apos;t answer that</h1>
        <p className="mbs-2 text-muted">{cap(r.error).replace(/\.?$/, ".")}</p>
      </div>
    );
  }
  const initial = await builderInitial(r.loaded.scenario, r.loaded.ask);
  const [competitions, extras] = await Promise.all([search("competition", "", 50), answerExtras(r.loaded, initial.values)]);
  return <AnswerView loaded={r.loaded} initial={initial} competitions={competitions} extras={extras} />;
}
