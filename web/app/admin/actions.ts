"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { db } from "@previouslyon/engine";
import { ADMIN_COOKIE, allow, clientKey, isAdmin } from "@/lib/guard";
import { passwordMatches, SESSION_DAYS, signSession } from "@/lib/session";

export async function login(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret) return { error: "Admin is off: set ADMIN_PASSWORD." };
  if (!(await allow(`login:${await clientKey()}`, 10, 15))) return { error: "Too many tries. Wait 15 minutes." };
  if (!passwordMatches(String(form.get("password") ?? ""), secret)) return { error: "Wrong password." };
  (await cookies()).set(ADMIN_COOKIE, signSession(secret), {
    httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production",
    path: "/admin", maxAge: SESSION_DAYS * 86_400,
  });
  revalidatePath("/admin");
  return {};
}

export async function logout() {
  (await cookies()).delete({ name: ADMIN_COOKIE, path: "/admin" });
  revalidatePath("/admin");
}

const STATUSES = ["new", "accepted", "rejected", "duplicate"];

export async function setStatus(form: FormData) {
  if (!(await isAdmin())) throw new Error("not signed in");
  const id = Number(form.get("id"));
  const status = String(form.get("status"));
  if (!Number.isInteger(id) || !STATUSES.includes(status)) throw new Error("bad input");
  await db().query("UPDATE suggestions SET status = $1 WHERE id = $2", [status, id]);
  revalidatePath("/admin");
}
