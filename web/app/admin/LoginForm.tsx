"use client";
import { useActionState } from "react";
import { login } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  return (
    <form action={action} className="max-w-xs space-y-3">
      <label className="block">
        <span className="mbe-1 block text-sm text-muted">password</span>
        <input type="password" name="password" required autoComplete="current-password"
               className="w-full rounded-sm border border-line bg-surface px-3 py-2" />
      </label>
      {state.error && <p role="alert" className="text-accent">{state.error}</p>}
      <button type="submit" disabled={pending} className="press rounded-sm bg-accent px-3 py-2 font-display text-base font-semibold text-on-accent uppercase">
        sign in
      </button>
    </form>
  );
}
