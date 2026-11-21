// The wordmark: a plain rewind mark (two play triangles turned back) and PREVIOUSLY ON, each letter on
// its own split-flap tile. Inline SVG so the letters use the page's Oswald font.
// Colours match the hero flaps (.sf-top / .sf-bottom) and app/icon.svg.

const TILE = { w: 15, h: 24, gap: 1.5, word: 6 };
const ICON_W = 24;
const TOP = "#2a4262";
const BOTTOM = "#21344d";
const HINGE = "#14243a";

/** A flap tile: lighter top half, darker bottom half; the hinge line is drawn over the content. */
function Tile({ x, w }: { x: number; w: number }) {
  return (
    <g>
      <rect x={x} y={0} width={w} height={TILE.h} rx={2.5} fill={BOTTOM} />
      <path d={`M${x} ${TILE.h / 2} V2.5 a2.5 2.5 0 0 1 2.5 -2.5 H${x + w - 2.5} a2.5 2.5 0 0 1 2.5 2.5 V${TILE.h / 2} Z`} fill={TOP} />
    </g>
  );
}
const hinge = (x: number, w: number) => <line x1={x} x2={x + w} y1={TILE.h / 2} y2={TILE.h / 2} stroke={HINGE} strokeWidth={1} />;

/** The rewind mark (two play triangles turned back), plain: the favicon and the logo's first mark. */
export function RewindMark({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${ICON_W} ${TILE.h}`} className={className} aria-hidden="true">
      <path d="M3 12 L12 5.5 V18.5 Z M12 12 L21 5.5 V18.5 Z" fill="#ff7f89" stroke="#ff7f89" strokeWidth={2.5} strokeLinejoin="round" />
    </svg>
  );
}

const WORDS = ["PREVIOUSLY", "ON"];
const LETTERS: { ch: string; x: number }[] = [];
let x = 0;
for (const [wi, word] of WORDS.entries()) {
  if (wi > 0) x += TILE.word - TILE.gap;
  for (const ch of word) { LETTERS.push({ ch, x }); x += TILE.w + TILE.gap; }
}
const WORDS_W = x - TILE.gap;

/** PREVIOUSLY ON on flap tiles (no icon): pair with RewindMark. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${WORDS_W} ${TILE.h}`} className={className} aria-hidden="true">
      {LETTERS.map((l) => <Tile key={l.x} x={l.x} w={TILE.w} />)}
      <g fill="#f5f0e6" fontFamily='"Oswald Variable", "Arial Narrow", sans-serif' fontWeight={600} fontSize={17}
         textAnchor="middle" dominantBaseline="central">
        {LETTERS.map((l) => <text key={l.x} x={l.x + TILE.w / 2} y={TILE.h / 2 + 0.5}>{l.ch}</text>)}
      </g>
      {LETTERS.map((l) => <g key={l.x}>{hinge(l.x, TILE.w)}</g>)}
    </svg>
  );
}
