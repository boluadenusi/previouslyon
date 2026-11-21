// Admin session token: "<expiry ms>.<hmac>", signed with a key derived from ADMIN_PASSWORD,
// so changing the password logs everyone out. Pure functions so they can be tested.
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_DAYS = 7;

function mac(secret: string, payload: string): string {
  return createHmac("sha256", `previouslyon-admin:${secret}`).update(payload).digest("base64url");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function signSession(secret: string, now = Date.now()): string {
  const exp = String(now + SESSION_DAYS * 86_400_000);
  return `${exp}.${mac(secret, exp)}`;
}

export function verifySession(token: string | undefined, secret: string | undefined, now = Date.now()): boolean {
  if (!token || !secret) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return false;
  return same(sig, mac(secret, exp));
}

/** Constant-time password check; false when no password is configured (admin disabled). */
export function passwordMatches(given: string, secret: string | undefined): boolean {
  if (!secret) return false;
  // compare fixed-length digests so the length of the password doesn't leak either
  const h = (s: string) => createHmac("sha256", "previouslyon-pw").update(s).digest("base64url");
  return same(h(given), h(secret));
}
