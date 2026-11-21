// A stadium floodlight pylon at the right edge of the hero board: a four-legged lattice tower with
// X-bracing and a ladder, a service platform, and a headframe of 15 lamps. The beam (CSS,
// .floodlight-beam) starts at the lamps and is aimed across at the flap board.
// Drawn 1:1 in pixels from the top-right corner so the CSS can find the lamps (--head-x/--head-y).

const W = 140;
const CX = 70;
const TOP = 100; // where the tower meets the platform
const BOTTOM = 1000; // runs off the bottom of any board; the card clips it
const BAY = 26;
/** Half-width of the front face at height y: the tower splays out towards the ground. */
const half = (y: number) => 9 + ((y - TOP) / (BOTTOM - TOP)) * 64;
const BACK = 0.62; // the back legs, seen through the lattice, sit closer together

function tower() {
  const front: string[] = [], back: string[] = [], rungs: string[] = [];
  front.push(`M${CX - half(TOP)} ${TOP} L${CX - half(BOTTOM)} ${BOTTOM} M${CX + half(TOP)} ${TOP} L${CX + half(BOTTOM)} ${BOTTOM}`);
  back.push(`M${CX - half(TOP) * BACK} ${TOP} L${CX - half(BOTTOM) * BACK} ${BOTTOM} M${CX + half(TOP) * BACK} ${TOP} L${CX + half(BOTTOM) * BACK} ${BOTTOM}`);
  for (let y = TOP; y < BOTTOM; y += BAY) {
    const y2 = y + BAY, a = half(y), b = half(y2);
    front.push(`M${CX - a} ${y} H${CX + a}`, `M${CX - a} ${y} L${CX + b} ${y2}`, `M${CX + a} ${y} L${CX - b} ${y2}`);
    // back face: one diagonal per bay, the other way round
    const ab = a * BACK, bb = b * BACK;
    back.push(`M${CX + ab} ${y} L${CX - bb} ${y2}`);
  }
  for (let y = TOP + 4; y < BOTTOM; y += 7) rungs.push(`M${CX - 3} ${y} H${CX + 3}`);
  return { front: front.join(""), back: back.join(""), rungs: rungs.join("") };
}
const T = tower();

// headframe: 3 rows of 5 lamps, centred on (CX, HY) and tilted TILT degrees towards the board
const HY = 44;
const TILT = -8;
const FRAME = { w: 112, h: 64 };
const LAMPS = Array.from({ length: 15 }, (_, i) => ({ cx: CX + ((i % 5) - 2) * 21, cy: HY + (Math.floor(i / 5) - 1) * 19 }));
/** Where the bottom edge of the tilted frame is, dx along from its centre: the posts end there. */
const frameBottom = (dx: number) => {
  const t = (TILT * Math.PI) / 180;
  return HY + dx * Math.sin(t) + (FRAME.h / 2) * Math.cos(t);
};
const STEEL = "#8ea3bd";

export function Floodlight() {
  return (
    <div aria-hidden="true" className="floodlight">
      <div className="floodlight-beam" />
      <svg className="floodlight-mast" width={W} height={BOTTOM} viewBox={`0 0 ${W} ${BOTTOM}`}>
        <defs>
          <radialGradient id="fl-lamp" cx="0.42" cy="0.4">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.45" stopColor="#fff4d2" />
            <stop offset="1" stopColor="#cbb680" />
          </radialGradient>
          <filter id="fl-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>

        {/* tower: back legs dim behind, ladder up the middle, front face on top */}
        <g fill="none" stroke={STEEL} strokeLinecap="round">
          <path d={T.back} strokeWidth="1" opacity="0.18" />
          <path d={`M${CX - 3} ${TOP} V${BOTTOM} M${CX + 3} ${TOP} V${BOTTOM}`} strokeWidth="0.8" opacity="0.3" />
          <path d={T.rungs} strokeWidth="0.8" opacity="0.25" />
          <path d={T.front} strokeWidth="1.1" opacity="0.42" />
        </g>

        {/* service platform with railing, braced back to the tower */}
        <g fill="none" stroke={STEEL} strokeLinecap="round" opacity="0.55">
          <path d={`M${CX - 46} ${TOP} H${CX + 46}`} strokeWidth="2.5" />
          <path d={`M${CX - 46} ${TOP - 11} H${CX + 46}`} strokeWidth="1" />
          {Array.from({ length: 9 }, (_, i) => CX - 44 + i * 11).map((x) => (
            <path key={x} d={`M${x} ${TOP} V${TOP - 11}`} strokeWidth="1" />
          ))}
          <path d={`M${CX - 46} ${TOP} L${CX - half(TOP + 40)} ${TOP + 40} M${CX + 46} ${TOP} L${CX + half(TOP + 40)} ${TOP + 40}`} strokeWidth="1.2" />
        </g>

        {/* two posts from the platform rail up to the frame, which pivots on them */}
        <path d={`M${CX - 24} ${TOP - 11} V${frameBottom(-24)} M${CX + 24} ${TOP - 11} V${frameBottom(24)}`}
              stroke={STEEL} strokeWidth="2.5" opacity="0.6" />
        <g transform={`rotate(${TILT} ${CX} ${HY})`}>
          <rect x={CX - FRAME.w / 2} y={HY - FRAME.h / 2} width={FRAME.w} height={FRAME.h} rx="3"
                fill="#0b1422" stroke={STEEL} strokeWidth="1.5" strokeOpacity="0.7" />
          {/* glare spilling round the lamps */}
          <rect x={CX - FRAME.w / 2 + 4} y={HY - FRAME.h / 2 + 4} width={FRAME.w - 8} height={FRAME.h - 8}
                fill="#fff1c9" opacity="0.55" filter="url(#fl-glow)" />
          {LAMPS.map((l) => (
            <g key={`${l.cx}-${l.cy}`}>
              <circle cx={l.cx} cy={l.cy} r="9" fill="#1a2738" stroke={STEEL} strokeOpacity="0.5" />
              <circle cx={l.cx} cy={l.cy} r="6.5" fill="url(#fl-lamp)" />
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
