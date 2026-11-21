"use client";
import { useState } from "react";

/**
 * One split-flap character. When `char` changes, the old top leaf falls away and the new
 * bottom leaf swings down after it, in 3D, like a departures board. Purely visual: wrap a
 * row of these in an element with an aria-label.
 */
export function SplitFlap({ char, delayMs = 0 }: { char: string; delayMs?: number }) {
  const [shown, setShown] = useState(char);
  const [prev, setPrev] = useState(char);
  const [flip, setFlip] = useState(0);
  // React's "adjust state when a prop changes" pattern: no effect, no extra render pass
  if (char !== shown) {
    setPrev(shown);
    setShown(char);
    setFlip((f) => f + 1);
  }
  const delay = { animationDelay: `${delayMs}ms` };
  return (
    <span className="sf" aria-hidden="true">
      <span className="sf-half sf-top"><span>{shown}</span></span>
      <span className="sf-half sf-bottom"><span>{shown}</span></span>
      {flip > 0 && (
        <span key={flip}>
          {/* the old bottom stays until the new bottom leaf lands over it */}
          <span className="sf-half sf-bottom sf-hold" style={delay}><span>{prev}</span></span>
          <span className="sf-half sf-top sf-leaf-top" style={delay}><span>{prev}</span></span>
          <span className="sf-half sf-bottom sf-leaf-bottom" style={delay}><span>{shown}</span></span>
        </span>
      )}
    </span>
  );
}

/** A number on split flaps, "3,156": commas stay put, digits flip, staggered left to right. */
export function FlapNumber({ value, minDigits = 1 }: { value: number; minDigits?: number }) {
  const text = value.toLocaleString("en-GB", { minimumIntegerDigits: minDigits, useGrouping: true });
  return (
    <span role="img" aria-label={value.toLocaleString("en-GB")} className="inline-flex items-end gap-[0.06em]">
      {[...text].map((ch, i) =>
        ch === ","
          ? <span key={`c${i}`} aria-hidden="true" className="self-end px-[0.02em] text-muted">,</span>
          : <SplitFlap key={`d${text.length - i}`} char={ch} delayMs={60 * i} />,
      )}
    </span>
  );
}
