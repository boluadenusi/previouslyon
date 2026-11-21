import { search } from "@previouslyon/engine";
import type { EntityKind } from "@previouslyon/engine/types";

const KINDS: EntityKind[] = ["player", "club", "coach", "competition"];

// Typeahead for the builder. search() escapes LIKE wildcards and caps term length and limit.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const kind = u.searchParams.get("kind") as EntityKind;
  if (!KINDS.includes(kind)) return Response.json({ error: "bad kind" }, { status: 400 });
  const hits = await search(kind, u.searchParams.get("q") ?? "", 8);
  return Response.json(hits, { headers: { "Cache-Control": "public, max-age=300" } });
}
