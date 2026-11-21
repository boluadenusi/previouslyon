"use client";
import { useEffect, useRef, useState } from "react";
import type { EntityKind } from "@previouslyon/engine/types";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from "./motion/combobox";

export interface Picked {
  id: number;
  name: string;
}

interface Hit extends Picked {
  detail: string | null;
}

const PLACEHOLDER: Record<EntityKind, string> = {
  player: "pick a player", club: "pick a club", coach: "pick a manager", competition: "pick a competition",
};

/** beUI Combobox: the slot opens a panel with its own search box. Results come from the server search. */
export function EntityPicker({ kind, value, onChange, label }: {
  kind: EntityKind; value: Picked | null; onChange: (v: Picked | null) => void; label: string;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const req = useRef(0);
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) return;
    const n = ++req.current;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/search?kind=${kind}&q=${encodeURIComponent(q)}`);
      if (n === req.current && res.ok) setHits(await res.json());
    }, 200);
    return () => clearTimeout(t);
  }, [q, kind]);

  const shown = q.length >= 2 ? hits : [];
  return (
    <span className="inline-block align-middle font-body normal-case">
      <Combobox
        value={value ? String(value.id) : undefined}
        onValueChange={(v) => {
          const h = shown.find((x) => String(x.id) === v);
          if (h) onChange({ id: h.id, name: h.name });
        }}
        query={query}
        onQueryChange={setQuery}
        filter={() => true} // the server already filtered
        labels={{ inputPlaceholder: `Type a ${kind === "coach" ? "manager" : kind}'s name` }}
      >
        <ComboboxTrigger
          className={`min-w-[13ch] rounded-sm border bg-flap px-2 py-1 font-display [font-size:inherit] tracking-wide text-accent uppercase ${value ? "border-accent" : "border-dashed border-line"}`}>
          {/* the picked name is passed in so it survives the list closing */}
          <ComboboxValue placeholder={<span className="text-muted/70">{label === "opponent" ? "pick an opponent" : PLACEHOLDER[kind]}</span>}>{value?.name}</ComboboxValue>
        </ComboboxTrigger>
        <ComboboxContent className="w-80 max-w-[90vw]">
          {/* inset from the panel edge; the focus colour shows only as an underline, not a box */}
          <ComboboxInput aria-label={label} wrapperClassName="px-3 border-b-2 border-line focus-within:border-accent"
                         className="outline-none!" />
          <ComboboxList ariaLabel={`${label} results`}>
            {shown.map((h) => (
              <ComboboxItem key={h.id} value={String(h.id)} textValue={h.name}>
                <span className="block">{h.name}</span>
                {h.detail && <span className="block text-sm text-muted">{h.detail}</span>}
              </ComboboxItem>
            ))}
            <ComboboxEmpty>{q.length < 2 ? "Type at least two letters." : "No matches yet."}</ComboboxEmpty>
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </span>
  );
}
