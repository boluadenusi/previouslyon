import "server-only";
import { createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db } from "@previouslyon/engine";
import { verifySession } from "./session";

export const ADMIN_COOKIE = "po_admin";

/** Salted hash of the caller's IP: enough to rate-limit, not enough to identify anyone. */
export async function clientKey(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  return createHash("sha256").update(`${process.env.IP_SALT ?? "dev-salt"}:${ip}`).digest("base64url").slice(0, 22);
}

/** Records one hit and says whether the caller is still under `limit` hits in `windowMin`. Shared across instances (DB). */
export async function allow(bucket: string, limit: number, windowMin: number): Promise<boolean> {
  const pool = db();
  await pool.query("DELETE FROM rate_hits WHERE at < now() - interval '1 day'");
  const r = await pool.query<{ n: number }>(
    `WITH ins AS (INSERT INTO rate_hits (bucket) VALUES ($1))
     SELECT count(*)::int AS n FROM rate_hits WHERE bucket = $1 AND at > now() - make_interval(mins => $2)`,
    [bucket, windowMin],
  );
  return (r.rows[0]?.n ?? 0) < limit; // count excludes the row just inserted (same snapshot)
}

export async function isAdmin(): Promise<boolean> {
  return verifySession((await cookies()).get(ADMIN_COOKIE)?.value, process.env.ADMIN_PASSWORD);
}
