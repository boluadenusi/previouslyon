import { describe, expect, it } from "vitest";
import { passwordMatches, signSession, verifySession } from "./session";

describe("admin session", () => {
  const now = Date.parse("2026-11-19T12:00:00Z");

  it("accepts its own token until it expires", () => {
    const t = signSession("hunter2", now);
    expect(verifySession(t, "hunter2", now + 1000)).toBe(true);
    expect(verifySession(t, "hunter2", now + 8 * 86_400_000)).toBe(false);
  });

  it("rejects tampered tokens, other passwords and missing config", () => {
    const t = signSession("hunter2", now);
    const [exp, sig] = t.split(".");
    expect(verifySession(`${Number(exp) + 99999999}.${sig}`, "hunter2", now)).toBe(false); // extended expiry
    expect(verifySession(t, "different", now)).toBe(false); // password changed
    expect(verifySession(t, undefined, now)).toBe(false); // admin disabled
    expect(verifySession("garbage", "hunter2", now)).toBe(false);
    expect(verifySession(undefined, "hunter2", now)).toBe(false);
  });

  it("checks the password and refuses when none is set", () => {
    expect(passwordMatches("hunter2", "hunter2")).toBe(true);
    expect(passwordMatches("hunter3", "hunter2")).toBe(false);
    expect(passwordMatches("", undefined)).toBe(false);
  });
});
