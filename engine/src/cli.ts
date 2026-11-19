// Try a scenario from the terminal:
//   npm run ask -- club_won_run club=Barcelona n=5 --as-of=2017-07-01
//   npm run ask -- player_scored_n player="Lionel Messi" n=3 --comp=league
//   npm run ask -- list
import { ask, closeDb, getScenario, search, SCENARIOS } from "./index.ts";
import type { CompetitionFilter, EntityKind, Filters } from "./types.ts";

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

async function main() {
  const [id, ...rest] = process.argv.slice(2);
  if (!id || id === "list") {
    for (const s of SCENARIOS) console.log(`${s.id.padEnd(28)} ${s.scope.padEnd(8)} ${s.title}`);
    return;
  }
  const s = getScenario(id);
  const inputs: Record<string, number> = {};
  const filters: Filters = {};
  for (const arg of rest) {
    const [k, ...v] = arg.replace(/^--/, "").split("=");
    const val = v.join("=");
    if (k === "as-of") filters.asOf = new Date(val);
    else if (k === "comp") filters.competition = (/^\d+$/.test(val) ? Number(val) : val) as CompetitionFilter;
    else if (k === "venue") filters.venue = val as Filters["venue"];
    else if (k === "vs") filters.opponentId = (await search("club", val, 1))[0]?.id;
    else if (k && s.inputs[k]?.kind === "number") inputs[k] = Number(val);
    else if (k && s.inputs[k]) {
      const hit = /^\d+$/.test(val) ? { id: Number(val), name: val } : (await search(s.inputs[k]!.kind as EntityKind, val, 1))[0];
      if (!hit) throw new Error(`no ${s.inputs[k]!.kind} matching '${val}'`);
      inputs[k] = hit.id;
    } else throw new Error(`unknown argument ${arg}`);
  }

  const a = await ask({ scenarioId: id, inputs, filters });
  console.log(`\n${a.question}?`);
  const show = (label: string, o: typeof a.latest) => {
    if (!o) return;
    const span = o.length > 1 ? `${fmtDate(o.start)} -> ${fmtDate(o.end)} (${o.length} games${o.ongoing ? ", ongoing" : ""})` : fmtDate(o.end);
    console.log(`  ${label}: ${o.entity.name}, ${span}${o.value != null ? `  [${o.value}]` : ""}`);
    for (const m of o.matches.slice(-6))
      console.log(`      ${fmtDate(m.kickoff)}  ${m.competition}: ${m.home} ${m.homeScore}-${m.awayScore} ${m.away}${m.homePens != null ? ` (pens ${m.homePens}-${m.awayPens})` : ""}`);
  };
  if (a.status === "none") console.log(`  Not since at least ${a.coverageFrom ?? "the start of our data"}.`);
  show(a.status === "ongoing" ? "Happening now" : "Latest", a.latest);
  show("Before that", a.previous);
  if (a.gapDays != null) console.log(`  Gap: ${a.gapDays} days`);
  for (const o of a.earlier) show("Earlier", o);
  if (a.close) {
    console.log(`  Close: ${a.close.question}?`);
    show("  latest", a.close.latest);
  }
  if (a.dataNote) console.log(`  Note: ${a.dataNote}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(closeDb);
