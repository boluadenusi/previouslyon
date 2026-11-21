import { fieldsFor } from "./fields.ts";
import type { Ask, Cond, Scenario, Value } from "./types.ts";

export class ScenarioError extends Error {}
export class InputError extends Error {}

function walk(c: Cond, visit: (leaf: Extract<Cond, { field: string }>) => void): void {
  if ("all" in c) c.all.forEach((x) => walk(x, visit));
  else if ("any" in c) c.any.forEach((x) => walk(x, visit));
  else if ("not" in c) walk(c.not, visit);
  else visit(c);
}

/** Checks a definition. Called for every scenario when the catalogue loads, so a broken one fails loudly. */
export function validateScenario(s: Scenario): void {
  const errs: string[] = [];
  const fields = fieldsFor(s.subject);
  const refs = new Set<string>();
  const ref = (v: Value, where: string, wantNumber = false) => {
    if (typeof v === "object") {
      refs.add(v.input);
      const inp = s.inputs[v.input];
      if (!inp) errs.push(`${where}: unknown input '${v.input}'`);
      else if (wantNumber && inp.kind !== "number") errs.push(`${where}: input '${v.input}' must be a number`);
    } else if (wantNumber && typeof v !== "number") errs.push(`${where}: must be a number`);
  };

  if (s.condition) {
    walk(s.condition, (leaf) => {
      const f = fields[leaf.field];
      if (!f) return errs.push(`condition: unknown ${s.subject} field '${leaf.field}'`);
      ref(leaf.value, `condition on ${leaf.field}`, f.type === "number");
      if (f.type === "id") {
        const inp = typeof leaf.value === "object" ? s.inputs[leaf.value.input] : undefined;
        if (!inp || inp.kind === "number" || leaf.op !== "=") errs.push(`condition on ${leaf.field}: compare with '=' to an entity input`);
      }
      if (f.type === "result" && typeof leaf.value === "string" && !["W", "D", "L"].includes(leaf.value))
        errs.push(`condition on ${leaf.field}: result must be W, D or L`);
      if (f.type === "result" && !["=", "!="].includes(leaf.op)) errs.push(`condition on ${leaf.field}: use = or !=`);
      if (f.type === "boolean" && (typeof leaf.value !== "boolean" || leaf.op !== "="))
        errs.push(`condition on ${leaf.field}: boolean fields take '= true/false'`);
    });
  } else if (s.shape !== "window") errs.push("single/run scenarios need a condition");

  if (s.shape === "run") {
    if (!s.run) errs.push("run scenarios need run.length");
    else ref(s.run.length, "run.length", true);
  }
  if (s.shape === "window") {
    if (!s.window) errs.push("window scenarios need window.size/field/atLeast");
    else {
      ref(s.window.size, "window.size", true);
      ref(s.window.atLeast, "window.atLeast", true);
      if (fields[s.window.field]?.type !== "number") errs.push(`window.field '${s.window.field}' must be a number field`);
    }
  }

  const who = s.inputs[s.who.input];
  if (!who || who.kind === "number") errs.push(`who.input '${s.who.input}' must be an entity input`);
  refs.add(s.who.input);
  const expect = { player: "player_id", club: "team_id", coach: "coach_id", competition: "competition_id" } as const;
  if (who && who.kind !== "number" && expect[who.kind] !== s.who.column)
    errs.push(`who: a ${who.kind} input matches column ${expect[who.kind]}, not ${s.who.column}`);
  if (s.subject === "player" && s.who.column === "coach_id") errs.push("who: player rows have no coach_id");
  if (s.partitionBy === "coach_id" && s.subject !== "team") errs.push("partitionBy coach_id needs subject team");

  if (s.sequence === "club" && (s.subject !== "player" || s.who.column !== "player_id" || s.shape !== "run"))
    errs.push("sequence 'club' is only for player runs with a player input");

  if (s.relax) {
    if (s.inputs[s.relax]?.kind !== "number") errs.push(`relax: '${s.relax}' must be a number input`);
  }
  for (const m of s.title.matchAll(/\{(\w+)\}/g)) {
    if (!s.inputs[m[1]!]) errs.push(`title: unknown placeholder {${m[1]}}`);
    refs.add(m[1]!);
  }
  for (const name of Object.keys(s.inputs)) if (!refs.has(name)) errs.push(`input '${name}' is never used`);

  if (errs.length) throw new ScenarioError(`scenario ${s.id}:\n  - ${errs.join("\n  - ")}`);
}

/** Fills defaults and checks every input a user sent. Returns the resolved inputs. */
export function resolveInputs(s: Scenario, ask: Ask): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, inp] of Object.entries(s.inputs)) {
    let v = ask.inputs[name];
    if (v === undefined && inp.kind === "number") v = inp.default;
    if (v === undefined) throw new InputError(`missing ${inp.label}`);
    if (!Number.isInteger(v)) throw new InputError(`${inp.label} must be a whole number`);
    if (inp.kind === "number" && (v < inp.min || v > inp.max))
      throw new InputError(`${inp.label} must be between ${inp.min} and ${inp.max}`);
    if (inp.kind !== "number" && v <= 0) throw new InputError(`invalid ${inp.label}`);
    out[name] = v;
  }
  for (const k of Object.keys(ask.inputs)) if (!(k in s.inputs)) throw new InputError(`unknown input '${k}'`);
  const f = ask.filters ?? {};
  if (f.competition !== undefined && !["all", "league", "cup", "uefa"].includes(String(f.competition)) && !Number.isInteger(f.competition))
    throw new InputError("invalid competition filter");
  if (f.venue !== undefined && !["any", "home", "away"].includes(f.venue)) throw new InputError("invalid venue filter");
  if (f.opponentId !== undefined && !Number.isInteger(f.opponentId)) throw new InputError("invalid opponent");
  if (f.asOf !== undefined && Number.isNaN(f.asOf.getTime())) throw new InputError("invalid date");
  return out;
}
