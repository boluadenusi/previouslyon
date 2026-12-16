// URL <-> engine question, in one place.
//   /q/club_won_run?club=9825&n=8&comp=league&venue=home&vs=8650&asof=2020-01-01
// Scenario inputs use their own names; filters use comp / venue / vs / asof.
// Anything else in the query (utm_*, fbclid...) is ignored.
import { InputError } from "@previouslyon/engine/validate";
import type { Ask, CompetitionFilter, Filters, Scenario } from "@previouslyon/engine/types";

type Params = Record<string, string | string[] | undefined>;

const KINDS = ["all", "league", "cup", "uefa"];

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function int(name: string, v: string): number {
  // ESPN-only teams/players are 1e9 + ESPN id, so ids run to 10+ digits; 15 stays a safe integer.
  if (!/^-?\d{1,15}$/.test(v)) throw new InputError(`${name} must be a whole number`);
  return Number(v);
}

export function askFromParams(s: Scenario, params: Params): Ask {
  const inputs: Record<string, number> = {};
  for (const name of Object.keys(s.inputs)) {
    const v = one(params[name]);
    if (v !== undefined && v !== "") inputs[name] = int(name, v);
  }
  const filters: Filters = {};
  const comp = one(params.comp);
  if (comp && comp !== "all") {
    if (KINDS.includes(comp)) filters.competition = comp as CompetitionFilter;
    else filters.competition = int("comp", comp);
  }
  const venue = one(params.venue);
  if (venue === "home" || venue === "away") filters.venue = venue;
  else if (venue && venue !== "any") throw new InputError("venue must be home or away");
  const vs = one(params.vs);
  if (vs) filters.opponentId = int("vs", vs);
  const asof = one(params.asof);
  if (asof) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asof) || Number.isNaN(Date.parse(asof))) throw new InputError("asof must be YYYY-MM-DD");
    filters.asOf = new Date(`${asof}T00:00:00Z`);
  }
  return { scenarioId: s.id, inputs, filters };
}

/** Query string for an Ask (no leading "?"), keys in a stable order so equal questions share a URL. */
export function paramsFromAsk(ask: Ask): string {
  const q = new URLSearchParams();
  for (const k of Object.keys(ask.inputs).sort()) q.set(k, String(ask.inputs[k]));
  const f = ask.filters ?? {};
  if (f.competition !== undefined && f.competition !== "all") q.set("comp", String(f.competition));
  if (f.venue && f.venue !== "any") q.set("venue", f.venue);
  if (f.opponentId !== undefined) q.set("vs", String(f.opponentId));
  if (f.asOf) q.set("asof", f.asOf.toISOString().slice(0, 10));
  return q.toString();
}

export function answerPath(ask: Ask): string {
  const qs = paramsFromAsk(ask);
  return `/q/${ask.scenarioId}${qs ? `?${qs}` : ""}`;
}
