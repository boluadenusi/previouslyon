"use client";
import Link from "next/link";
import { type FormEvent, useState } from "react";

interface Reply { answer?: string; href?: string; error?: string }

/** Ask in plain English. The server talks to Claude (app/api/agent); this only sends the question. */
export function AskBox() {
  const [pending, setPending] = useState(false);
  const [reply, setReply] = useState<Reply>({});

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const question = new FormData(e.currentTarget).get("question");
    setPending(true);
    setReply({});
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      setReply(await res.json());
    } catch {
      setReply({ error: "Couldn't reach the server. Check your connection and try again." });
    }
    setPending(false);
  }

  return (
    <div className="space-y-3">
      <form onSubmit={submit}>
        <label htmlFor="ask" className="mbe-1 block text-sm text-muted">Ask in your own words</label>
        <div className="flex flex-wrap gap-2">
          <input id="ask" name="question" type="text" required minLength={5} maxLength={300} autoComplete="off"
            placeholder="When did Arsenal last lose at home?"
            className="min-w-0 flex-[1_1_16rem] rounded-sm border border-line bg-surface px-3 py-2" />
          <button type="submit" disabled={pending}
            className="press flex-auto rounded-sm bg-accent px-8 py-2 font-display text-base font-semibold tracking-wide text-on-accent uppercase hover:brightness-110 disabled:opacity-50 sm:flex-none">
            {pending ? "looking..." : "ask"}
          </button>
        </div>
      </form>
      {/* always on the page, so screen readers announce what appears in it */}
      <div role="status">
        {pending && <p className="text-muted">Checking every game since 2016. This can take a few seconds.</p>}
        {reply.answer && (
          <div className="rounded-sm border border-line bg-surface p-4">
            <p className="text-lg break-words">{reply.answer}</p>
            {reply.href && <Link href={reply.href} className="mbs-2 inline-block text-accent underline">See the full answer</Link>}
          </div>
        )}
        {reply.error && <p className="text-accent">{reply.error}</p>}
      </div>
    </div>
  );
}
