"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SCENARIOS } from "@previouslyon/engine/scenarios";
import type { Ask, CompetitionFilter, Scenario, Scope } from "@previouslyon/engine/types";
import { answerPath } from "@/lib/askParams";
import { cap } from "@/lib/format";
import { EntityPicker, type Picked } from "./EntityPicker";
import { NumberStepper } from "./NumberStepper";
import { Tabs, TabsList, TabsTrigger } from "./motion/tabs";

export interface Competition { id: number; name: string; detail: string | null }
type Value = number | Picked | null;
export interface BuilderInitial {
  scenarioId: string;
  values: Record<string, Value>;
  comp?: string;
  venue?: "home" | "away";
  opponent?: Picked | null;
}

const SCOPES: { id: Scope; label: string }[] = [
  { id: "player", label: "Player" }, { id: "club", label: "Club" }, { id: "manager", label: "Manager" }, { id: "league", label: "League" },
];

const byId = (id: string) => SCENARIOS.find((s) => s.id === id)!;

/** "Last time {club} won {n} games in a row" -> "club won N games in a row" for the question menu. */
function menuLabel(s: Scenario): string {
  return cap(s.title.replace(/^last time\s+/i, "")
    .replace(/\{(\w+)\}/g, (_, k: string) => (s.inputs[k]?.kind === "number" ? "N" : s.inputs[k]?.label ?? k)));
}

function defaults(s: Scenario, keep: Record<string, Value>): Record<string, Value> {
  const out: Record<string, Value> = {};
  for (const [k, inp] of Object.entries(s.inputs)) {
    if (inp.kind === "number") out[k] = inp.default;
    else out[k] = keep[k] && typeof keep[k] === "object" ? keep[k] : null; // inputs are named by kind (club, player...)
  }
  return out;
}

export function Builder({ competitions, initial }: { competitions: Competition[]; initial?: BuilderInitial }) {
  const router = useRouter();
  const start = byId(initial?.scenarioId ?? "club_won_run");
  const [scope, setScope] = useState<Scope>(start.scope);
  const [scenarioId, setScenarioId] = useState(start.id);
  const [values, setValues] = useState<Record<string, Value>>(initial?.values ?? defaults(start, {}));
  const [comp, setComp] = useState(initial?.comp ?? "all");
  const [venue, setVenue] = useState<"any" | "home" | "away">(initial?.venue ?? "any");
  const [opponent, setOpponent] = useState<Picked | null>(initial?.opponent ?? null);

  const s = byId(scenarioId);
  const inScope = useMemo(() => SCENARIOS.filter((x) => x.scope === scope), [scope]);
  const categories = [...new Set(inScope.map((x) => x.category))];
  const [category, setCategory] = useState(s.category);

  function choose(next: Scenario) {
    setScenarioId(next.id);
    setCategory(next.category);
    setValues((v) => defaults(next, v)); // keeps the picked club/player when switching questions
  }
  function chooseScope(sc: Scope) {
    setScope(sc);
    choose(SCENARIOS.find((x) => x.scope === sc)!);
  }
  function chooseCategory(c: string) {
    setCategory(c);
    choose(inScope.find((x) => x.category === c)!);
  }

  const ready = Object.values(values).every((v) => v !== null);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const inputs = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === "number" ? v : v!.id]));
    const filters: Ask["filters"] = {};
    if (s.scope !== "league" && comp !== "all") filters.competition = (/^\d+$/.test(comp) ? Number(comp) : comp) as CompetitionFilter;
    if (venue !== "any") filters.venue = venue;
    if (opponent) filters.opponentId = opponent.id;
    router.push(answerPath({ scenarioId: s.id, inputs, filters }));
  }

  const select = "w-full rounded-sm border border-line bg-surface px-3 py-2";
  return (
    <form onSubmit={submit} className="space-y-5">
      {/* beUI Tabs: a spring indicator slides to the chosen scope and category */}
      <Tabs value={scope} onValueChange={(v) => chooseScope(v as Scope)} variant="pill">
        <TabsList aria-label="ask about a">
          {SCOPES.map((sc) => (
            <TabsTrigger key={sc.id} value={sc.id} className="font-display text-sm font-semibold tracking-wide uppercase">{sc.label}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="space-y-3">
        <Tabs value={category} onValueChange={chooseCategory} variant="underline">
          <TabsList aria-label="category">
            {categories.map((c) => <TabsTrigger key={c} value={c}>{cap(c)}</TabsTrigger>)}
          </TabsList>
        </Tabs>
        <label className="block">
          <span className="mbe-1 block text-sm text-muted">Question</span>
          <select className={select} value={s.id} onChange={(e) => choose(byId(e.target.value))}>
            {inScope.filter((x) => x.category === category).map((x) => <option key={x.id} value={x.id}>{menuLabel(x)}</option>)}
          </select>
        </label>
      </div>

      <div className="relative font-display text-2xl leading-relaxed uppercase lg:text-3xl">
        {s.title.split(/(\{\w+\})/).map((part, i) => {
          const key = part.match(/^\{(\w+)\}$/)?.[1];
          const inp = key ? s.inputs[key] : undefined;
          if (!key || !inp) return <span key={i}>{part}</span>;
          if (inp.kind === "number")
            return <NumberStepper key={key} label={inp.label} min={inp.min} max={inp.max} value={values[key] as number}
                                  onChange={(n) => setValues((v) => ({ ...v, [key]: n }))} />;
          if (inp.kind === "competition") {
            const cur = values[key] as Picked | null;
            return (
              <select key={key} aria-label={inp.label} value={cur?.id ?? ""} className="border-b-2 border-accent bg-transparent text-accent"
                onChange={(e) => { const c = competitions.find((x) => x.id === Number(e.target.value)); setValues((v) => ({ ...v, [key]: c ? { id: c.id, name: c.name } : null })); }}>
                <option value="" className="bg-surface">Pick one</option>
                {competitions.map((c) => <option key={c.id} value={c.id} className="bg-surface">{c.name}</option>)}
              </select>
            );
          }
          return <EntityPicker key={key} kind={inp.kind} label={inp.label} value={values[key] as Picked | null}
                               onChange={(p) => setValues((v) => ({ ...v, [key]: p }))} />;
        })}
        ?
      </div>

      <details className="rounded-sm border border-line px-3 py-2">
        <summary className="cursor-pointer text-sm text-muted">Filters</summary>
        <div className="mbs-3 grid gap-3 sm:grid-cols-2">
          {s.scope !== "league" && (
            <label className="block">
              <span className="mbe-1 block text-sm text-muted">Competition</span>
              <select className={select} value={comp} onChange={(e) => setComp(e.target.value)}>
                <option value="all">All competitions</option>
                <option value="league">League games</option>
                <option value="cup">Domestic cups</option>
                <option value="uefa">Europe</option>
                {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
          <label className="block">
            <span className="mbe-1 block text-sm text-muted">Where</span>
            <select className={select} value={venue} onChange={(e) => setVenue(e.target.value as typeof venue)}>
              <option value="any">Home and away</option>
              <option value="home">Home only</option>
              <option value="away">Away only</option>
            </select>
          </label>
          <div className="relative block">
            <span className="mbe-1 block text-sm text-muted">Against</span>
            <EntityPicker kind="club" label="opponent" value={opponent} onChange={setOpponent} />
          </div>
        </div>
      </details>

      <button type="submit" disabled={!ready}
        className="press w-full rounded-sm bg-accent px-3 py-2 font-display text-base font-semibold tracking-wide text-on-accent uppercase hover:brightness-110 disabled:opacity-40 sm:w-auto sm:px-8">
        {ready ? "when was it?" : "pick who first"}
      </button>
    </form>
  );
}
