"use server";
import { db } from "@previouslyon/engine";
import { allow, clientKey } from "@/lib/guard";

export interface SuggestState { ok?: boolean; error?: string }

const SCOPES = ["player", "club", "manager", "league"];

export async function suggest(_prev: SuggestState, form: FormData): Promise<SuggestState> {
  // bots fill every field; people never see this one
  if (String(form.get("website") ?? "") !== "") return { ok: true };
  const text = String(form.get("text") ?? "").trim().replace(/\s+/g, " ");
  const scope = String(form.get("scope") ?? "");
  if (text.length < 5 || text.length > 500) return { error: "Write between 5 and 500 characters." };
  if (scope && !SCOPES.includes(scope)) return { error: "Pick player, club, manager or league." };
  if (!(await allow(`suggest:${await clientKey()}`, 5, 60))) return { error: "That's a lot of ideas! Try again in an hour." };
  await db().query("INSERT INTO suggestions (scope, text) VALUES ($1, $2)", [scope || null, text]);
  return { ok: true };
}
