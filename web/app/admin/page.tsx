import type { Metadata } from "next";
import { db } from "@previouslyon/engine";
import { isAdmin } from "@/lib/guard";
import { cap, fmtDate } from "@/lib/format";
import { logout, setStatus } from "./actions";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };
export const dynamic = "force-dynamic";

interface Row { id: string; scope: string | null; text: string; status: string; created_at: Date }

export default async function AdminPage() {
  if (!(await isAdmin())) {
    return (
      <div className="space-y-4 pbs-8">
        <h1 className="font-display text-3xl uppercase">admin</h1>
        <LoginForm />
      </div>
    );
  }
  const { rows } = await db().query<Row>(
    `SELECT id, scope, text, status, created_at FROM suggestions
     ORDER BY (status = 'new') DESC, created_at DESC LIMIT 200`,
  );
  const fresh = rows.filter((r) => r.status === "new").length;
  return (
    <div className="space-y-5 pbs-8">
      <div className="flex items-baseline justify-between">
        <h1 className="font-display text-3xl uppercase">suggestions <span className="text-muted">({fresh} new)</span></h1>
        <form action={logout}><button className="text-sm text-muted underline">Sign out</button></form>
      </div>
      {rows.length === 0 && <p className="text-muted">Nothing yet.</p>}
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="space-y-2 py-3">
            <p className="text-sm text-muted">
              {fmtDate(r.created_at.toISOString())} · {cap(r.scope ?? "any")} · <span className={r.status === "new" ? "text-accent" : ""}>{cap(r.status)}</span>
            </p>
            <p className="break-words">{r.text}</p>
            <form action={setStatus} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={r.id} />
              {["accepted", "rejected", "duplicate", "new"].filter((s) => s !== r.status).map((s) => (
                <button key={s} name="status" value={s} className="rounded-sm border border-line px-2 py-1 text-sm hover:border-muted">{cap(s)}</button>
              ))}
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
