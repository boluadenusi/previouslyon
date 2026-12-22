import { beforeEach, expect, test, vi } from "vitest";

const answerQuestion = vi.fn();
const allow = vi.fn();
vi.mock("@/lib/agent", () => ({ answerQuestion }));
vi.mock("@/lib/guard", () => ({ allow, clientKey: async () => "visitor" }));
const { POST } = await import("@/app/api/agent/route");

const post = (body: string) => POST(new Request("http://x/api/agent", { method: "POST", body }));

beforeEach(() => {
  answerQuestion.mockReset().mockResolvedValue({ answer: "On 1 May.", href: "/q/x" });
  allow.mockReset().mockResolvedValue(true);
});

test("a good question gets an answer", async () => {
  const r = await post(JSON.stringify({ question: " when did Arsenal last lose? " }));
  expect([r.status, await r.json()]).toEqual([200, { answer: "On 1 May.", href: "/q/x" }]);
  expect(answerQuestion).toHaveBeenCalledWith("when did Arsenal last lose?");
});

test("bad or too many questions never reach Claude", async () => {
  for (const body of ["not json", "null", "{}", '{"question":7}', JSON.stringify({ question: "x".repeat(301) })])
    expect((await post(body)).status).toBe(400);
  const good = JSON.stringify({ question: "when did Arsenal last lose?" });
  allow.mockResolvedValueOnce(false);
  expect((await post(good)).status).toBe(429);
  allow.mockResolvedValueOnce(true).mockResolvedValueOnce(false); // visitor fine, whole site over
  expect((await post(good)).status).toBe(429);
  expect(answerQuestion).not.toHaveBeenCalled();
});

test("a failure hides its details", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  answerQuestion.mockRejectedValue(new Error("secret detail"));
  const r = await post(JSON.stringify({ question: "when did Arsenal last lose?" }));
  expect(r.status).toBe(502);
  expect(await r.text()).not.toContain("secret");
});
