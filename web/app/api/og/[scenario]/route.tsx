import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { Answer } from "@previouslyon/engine/types";
import { findScenario, loadAnswer } from "@/lib/answers";
import { ago, daysSince, headline } from "@/lib/format";
import { SITE_NAME } from "@/lib/site";
import { stampFor } from "@/lib/stamp";
import { PitchMark } from "@/components/PitchMark";

// Share preview (1200x630): the answer page's scoreboard, form strip and stamp.
const C = { bg: "#14243a", surface: "#21344d", text: "#f5f0e6", muted: "#b5c0cf", line: "#3c5069",
            accent: "#ff7f89", flap: "#0d1828", win: "#8fd3b6" };
const SQ = { W: C.win, D: C.line, L: C.accent } as const;

const fonts = Promise.all(["oswald-latin-400-normal.woff", "oswald-latin-500-normal.woff"]
  .map((f) => readFile(join(process.cwd(), "assets", f))));

function bigText(a: Answer): string[] {
  const l = a.latest;
  if (!l) return (a.coverageFrom ?? "Aug 2016").toUpperCase().split(" ");
  if (l.ongoing) return [String(l.length)];
  const d = new Date(l.end);
  return [String(d.getUTCDate()).padStart(2, "0"),
          d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).slice(0, 3).toUpperCase(),
          String(d.getUTCFullYear())];
}

function caption(a: Answer): string {
  const l = a.latest;
  if (!l) return "hasn't happened since at least";
  if (l.ongoing) return `games and counting · ${l.entity.name}`;
  return `${ago(daysSince(l.end))} · ${l.entity.name}`;
}

export async function GET(req: Request, ctx: { params: Promise<{ scenario: string }> }) {
  const s = findScenario((await ctx.params).scenario);
  if (!s) return new Response("not found", { status: 404 });
  let a: Answer;
  try {
    a = (await loadAnswer(s, Object.fromEntries(new URL(req.url).searchParams))).answer;
  } catch {
    return new Response("bad request", { status: 400 });
  }
  const [regular, medium] = await fonts;
  const stamp = stampFor(a);
  const form = s.shape === "run" && a.latest ? a.latest.matches.map((m) => m.result ?? "D") : [];
  const shown = form.slice(-20);
  const stampColour = stamp.tone === "win" ? C.win : C.accent;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
                    background: C.bg, color: C.text, padding: "56px 64px", fontFamily: "Oswald" }}>
        {/* the same marking as the scoreboard card on the site: centre circle, top right */}
        <PitchMark shape="centre" corner="top-right" size={380} opacity={0.08} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 26, letterSpacing: 6, color: C.muted }}>THE LAST TIME</div>
          <div style={{ fontSize: 58, fontWeight: 500, lineHeight: 1.05, marginTop: 8, maxWidth: 680 }}>
            {`${headline(a.question).toUpperCase()}?`}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          {!a.latest && <div style={{ fontSize: 24, letterSpacing: 4, color: C.muted, marginBottom: 12 }}>{caption(a).toUpperCase()}</div>}
          <div style={{ display: "flex", gap: 22 }}>
            {bigText(a).map((g, gi) => (
              <div key={gi} style={{ display: "flex", gap: 8 }}>
                {[...g].map((ch, ci) => (
                  <div key={ci} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 78, height: 104,
                                         background: C.flap, border: `2px solid ${C.line}`, borderRadius: 6, fontSize: 84, fontWeight: 500 }}>
                    {ch}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {a.latest && <div style={{ fontSize: 30, color: C.muted, marginTop: 16 }}>{caption(a).toUpperCase()}</div>}
          {shown.length > 0 && (
            <div style={{ display: "flex", gap: 6, marginTop: 18, alignItems: "center" }}>
              {form.length > shown.length && <div style={{ fontSize: 22, color: C.muted, marginRight: 6 }}>{`+${form.length - shown.length}`}</div>}
              {shown.map((r, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 34, height: 34,
                                      borderRadius: 3, background: SQ[r], color: r === "D" ? C.text : C.bg, fontSize: 20, fontWeight: 500 }}>
                  {r}
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ fontSize: 24, letterSpacing: 6, color: C.muted }}>{SITE_NAME.toUpperCase()}</div>
        </div>

        <div style={{ position: "absolute", top: 70, right: 64, display: "flex", transform: "rotate(-8deg)",
                      border: `4px solid ${stampColour}`, color: stamp.tone === "filled" ? C.bg : stampColour,
                      background: stamp.tone === "filled" ? C.accent : "transparent",
                      padding: "8px 18px", fontSize: 34, fontWeight: 500, letterSpacing: 3 }}>
          {stamp.text.toUpperCase()}
        </div>
      </div>
    ),
    {
      width: 1200, height: 630,
      fonts: [{ name: "Oswald", data: regular, weight: 400 }, { name: "Oswald", data: medium, weight: 500 }],
      headers: { "Cache-Control": "public, max-age=3600" },
    },
  );
}
