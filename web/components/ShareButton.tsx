"use client";
import { useState } from "react";

/** Native share sheet on phones; copies the link elsewhere. */
export function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        /* cancelled or unsupported: fall back to copy */
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={share}
      className="press rounded-sm bg-accent px-3 py-2 font-display text-sm font-semibold tracking-wide text-on-accent uppercase hover:brightness-110"
    >
      <span aria-live="polite">{copied ? "link copied" : "share"}</span>
    </button>
  );
}
