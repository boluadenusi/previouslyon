import { answerQuestion } from "@/lib/agent";
import { allow, clientKey } from "@/lib/guard";

export const maxDuration = 60; // seconds the host lets this run; the agent gives up at 45

const fail = (status: number, error: string) => Response.json({ error }, { status });

// POST { question } -> { answer, href? } or { error }. Everything that can refuse runs before Claude, which costs money.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (question.length < 5 || question.length > 300) return fail(400, "Write between 5 and 300 characters.");
  try {
    if (!(await allow(`agent:${await clientKey()}`, 10, 60))) return fail(429, "That's a lot of questions! Try again in an hour.");
    if (!(await allow("agent:everyone", 500, 1440))) return fail(429, "We've hit today's question limit. Try again tomorrow.");
    return Response.json(await answerQuestion(question));
  } catch (e) {
    console.error("agent failed:", e); // details stay in the server log
    return fail(502, "Couldn't answer that just now. Please try again.");
  }
}
