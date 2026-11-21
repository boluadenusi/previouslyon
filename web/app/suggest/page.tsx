import type { Metadata } from "next";
import { db } from "@previouslyon/engine";
import { fmtDate } from "@/lib/format";
import { SuggestForm } from "./SuggestForm";

export const metadata: Metadata = { title: "Suggest a question" };
export const revalidate = 300; // the accepted list refreshes every 5 minutes

interface Accepted { id: string; text: string; created_at: Date }

export default async function SuggestPage() {
  // only suggestions an admin accepted are shown publicly
  const accepted = await db()
    .query<Accepted>("SELECT id, text, created_at FROM suggestions WHERE status = 'accepted' ORDER BY created_at DESC LIMIT 5")
    .then((r) => r.rows, () => [] as Accepted[]); // the form still works if the list can't load

  return (
    <div className="space-y-5 pbs-8">
      <h1 className="font-display text-3xl uppercase">suggest a question</h1>
      <p className="text-muted">
        Want a &ldquo;last time&rdquo; we don&apos;t have yet? Tell us. No account needed.
      </p>
      <SuggestForm />

      {accepted.length > 0 && (
        <section className="border-bs border-line pbs-6">
          <h2 className="mbe-3 font-display text-2xl uppercase">recently accepted</h2>
          <p className="mbe-4 text-sm text-muted">Suggestions people sent that we&apos;re adding.</p>
          <ul className="grid gap-2">
            {accepted.map((s) => (
              <li key={s.id} className="rounded-sm border border-line px-3 py-2">
                <p className="break-words">{s.text}</p>
                <p className="tabular text-sm text-muted">Suggested {fmtDate(s.created_at.toISOString())}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
