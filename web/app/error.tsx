"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="pbs-8">
      <h1 className="font-display text-3xl uppercase">something went wrong</h1>
      <p className="mbs-2 text-muted">We couldn&apos;t load that answer. The database may be busy; try again in a moment.</p>
      <button type="button" onClick={reset} className="press mbs-4 rounded-sm border border-line px-3 py-2 font-display text-sm font-semibold uppercase">
        try again
      </button>
    </div>
  );
}
