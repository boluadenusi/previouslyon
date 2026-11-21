// Faint chalk pitch markings tucked into a card corner: the centre circle, a corner arc,
// or the 18-yard box. Plain SVG with inline styles only, so the share-image renderer can draw it too.
import type { CSSProperties, ReactElement } from "react";

export type PitchShape = "centre" | "corner" | "box";
export type PitchCorner = "top-left" | "top-right" | "bottom-right" | "bottom-center";

const SHAPES: PitchShape[] = ["centre", "corner", "box"];
const CORNERS: PitchCorner[] = ["top-left", "bottom-right"];

/** Same seed, same marking: an answer gets the same one on its page and its share image. */
export function pitchFor(seed: string): { shape: PitchShape; corner: PitchCorner } {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { shape: SHAPES[h % 3]!, corner: CORNERS[(h >>> 3) % 2]! };
}

// Drawn in a 160x160 box anchored at the top-left corner; the bottom-right corner is the same turned 180°.
// A plain function returning intrinsic elements (not a component): the share-image renderer only
// accepts real SVG elements inside <svg>.
function lines(shape: PitchShape, color: string): ReactElement[] {
  if (shape === "centre")
    // the whole circle and its spot, with the halfway line running vertically through and out both ends
    return [
      <circle key="c" cx="80" cy="90" r="50" />,
      <circle key="s" cx="80" cy="90" r="2.5" fill={color} />,
      <line key="l" x1="80" y1="20" x2="80" y2="170" />,
    ];
  if (shape === "corner")
    return [
      <path key="a" d="M 0 30 A 30 30 0 0 0 30 0" />,
      // further along the goal line: the edge of the 18-yard box
      <path key="b" d="M 118 -1 V 72 H 161" />,
    ];
  return [
    <rect key="b" x="-1" y="22" width="58" height="130" />,
    <rect key="s" x="-1" y="58" width="28" height="56" />,
    <circle key="p" cx="40" cy="86" r="2.5" fill={color} />,
    <path key="d" d="M 57 58 A 40 40 0 0 1 57 114" />,
  ];
}

export function PitchMark({ shape, corner, size = 160, color = "#f5f0e6", opacity = 0.1, style }: {
  shape: PitchShape; corner: PitchCorner; size?: number; color?: string; opacity?: number; style?: CSSProperties;
}) {
  // shapes are drawn with their "edge" on the left (touchline / goal line); place it on the chosen side
  const at: CSSProperties = {
    "top-left": { top: 0, left: 0 },
    "top-right": { top: 0, right: 0, transform: "scaleX(-1)" },
    "bottom-right": { bottom: 0, right: 0, transform: "rotate(180deg)" },
    // goal line along the bottom edge, opening upwards, centred
    "bottom-center": { bottom: 0, left: "50%", transform: "translateX(-50%) rotate(-90deg)" },
  }[corner];
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 160 160"
         style={{ position: "absolute", pointerEvents: "none", opacity, ...at, ...style }}>
      <g fill="none" stroke={color} strokeWidth="1.5">
        {lines(shape, color)}
      </g>
    </svg>
  );
}
