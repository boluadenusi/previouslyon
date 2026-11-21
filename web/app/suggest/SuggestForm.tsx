"use client";
import { useActionState } from "react";
import { suggest, type SuggestState } from "./actions";

export function SuggestForm() {
  const [state, action, pending] = useActionState<SuggestState, FormData>(suggest, {});
  if (state.ok) {
    return (
      <p role="status" className="rounded-sm bg-surface p-4">
        Thanks! We read every one. If it fits, it&apos;ll show up as a new question.
      </p>
    );
  }
  const field = "w-full rounded-sm border border-line bg-surface px-3 py-2";
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="mbe-1 block text-sm text-muted">About a</span>
        <select name="scope" className={field} defaultValue="">
          <option value="">Anything</option>
          <option value="player">Player</option>
          <option value="club">Club</option>
          <option value="manager">Manager</option>
          <option value="league">League</option>
        </select>
      </label>
      <label className="block">
        <span className="mbe-1 block text-sm text-muted">The question you want</span>
        <textarea name="text" required minLength={5} maxLength={500} rows={4} className={field}
                  placeholder="Last time a goalkeeper scored in the Champions League" />
      </label>
      {/* honeypot: hidden from people and screen readers */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {state.error && <p role="alert" className="text-accent">{state.error}</p>}
      <button type="submit" disabled={pending}
        className="press rounded-sm bg-accent px-3 py-2 font-display text-base font-semibold tracking-wide text-on-accent uppercase disabled:opacity-50">
        {pending ? "sending..." : "send it"}
      </button>
    </form>
  );
}
