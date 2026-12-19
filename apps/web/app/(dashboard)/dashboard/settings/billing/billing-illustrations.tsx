import type { CSSProperties, ReactNode } from "react";

// The billing pages' empty states, drawn small (they sit inside a section, with less
// room than a page's): the same language as the design system's EmptyIllustration —
// sheets on the card's ground, a 1px ink edge, grey text bars, the piece put forward
// in ink with a soft halo — at 176 × 104.

const ink = (percent: number) => `color-mix(in oklab, var(--foreground) ${percent}%, transparent)`;

const S = {
  sheet: { fill: "var(--card)", stroke: ink(13), strokeWidth: 1 },
  chosen: { fill: "var(--card)", stroke: ink(78), strokeWidth: 1 },
  halo: { fill: ink(5) },
  bar: { fill: ink(9) },
  barSoft: { fill: ink(6) },
  slot: { fill: ink(6) },
  mark: { fill: ink(78) },
} satisfies Record<string, CSSProperties>;

const Bar = ({ x, y, w, soft }: { x: number; y: number; w: number; soft?: boolean }) => (
  <rect x={x} y={y} width={w} height={6} rx={3} style={soft ? S.barSoft : S.bar} />
);

const Drawing = ({ children }: { children: ReactNode }) => (
  <svg
    aria-hidden
    viewBox="0 0 176 104"
    width={176}
    height={104}
    className="max-w-full [&_*]:[vector-effect:non-scaling-stroke]"
  >
    {children}
  </svg>
);

/** The billing details: a sheet's header, the business's mark and its address lines. */
export const BillingDetailsDrawing = () => (
  <Drawing>
    <rect x={21} y={9} width={134} height={86} rx={15} style={S.halo} />
    <rect x={24.5} y={12.5} width={127} height={79} rx={11.5} style={S.chosen} />
    <rect x={36} y={24} width={22} height={22} rx={7} style={S.slot} />
    <Bar x={66} y={27} w={56} />
    <Bar x={66} y={38} w={36} soft />
    <line x1={36} y1={56.5} x2={140} y2={56.5} style={{ stroke: ink(9), strokeWidth: 1 }} />
    <Bar x={36} y={66} w={72} soft />
    <Bar x={36} y={77} w={48} soft />
  </Drawing>
);

/** The statements: two months stacked, the newest forward with its total. */
export const BillingStatementsDrawing = () => (
  <Drawing>
    <rect x={44.5} y={6.5} width={103} height={70} rx={11.5} style={S.sheet} opacity={0.55} />
    <rect x={25} y={22} width={110} height={77} rx={15} style={S.halo} />
    <rect x={28.5} y={25.5} width={103} height={70} rx={11.5} style={S.chosen} />
    <Bar x={40} y={37} w={44} />
    <Bar x={40} y={50} w={64} soft />
    <Bar x={40} y={61} w={52} soft />
    <line x1={40} y1={73.5} x2={120} y2={73.5} style={{ stroke: ink(9), strokeWidth: 1 }} />
    <Bar x={40} y={81} w={30} soft />
    <rect x={92} y={79} width={28} height={10} rx={5} style={S.mark} />
  </Drawing>
);

/** The billing being set up: a statement still being drawn, dashed, its bar half filled. */
export const BillingSetupDrawing = () => (
  <Drawing>
    <rect x={21} y={9} width={134} height={86} rx={15} style={S.halo} />
    <rect
      x={24.5}
      y={12.5}
      width={127}
      height={79}
      rx={11.5}
      style={{ fill: "var(--card)", stroke: ink(22), strokeWidth: 1, strokeDasharray: "4 4" }}
    />
    <Bar x={38} y={26} w={48} />
    <Bar x={38} y={38} w={76} soft />
    <Bar x={38} y={49} w={60} soft />
    <rect x={38} y={68} width={100} height={8} rx={4} style={S.barSoft} />
    <rect x={38} y={68} width={46} height={8} rx={4} style={S.mark} />
  </Drawing>
);
