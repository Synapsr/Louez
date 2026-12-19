import type { CSSProperties, ReactNode } from "react";

import styles from "./how-it-works.module.css";

/**
 * « Comment ça marche » blocks: three steps, each a small line drawing in the
 * empty states' style (`EmptyIllustration`) over one sentence. The kit below
 * draws them in tokens only (ink, card), so they follow the mode; the
 * drawings are decorative. They draw themselves in, one step after the
 * other (`how-it-works.module.css`); a shape marked `data-loop` keeps a
 * quiet loop afterwards.
 */

/** How long a step takes to draw before the next one starts. */
const STEP_DELAY_MS = 900;

const WIDTH = 160;
const HEIGHT = 96;

const ink = (percent: number) => `color-mix(in oklab, var(--foreground) ${percent}%, transparent)`;
const INK_CHOSEN = ink(78);

/** The drawings' strokes and fills: a sheet, the chosen one, a dashed one, bars, threads. */
export const DRAWING_STYLES = {
  sheet: { fill: "var(--card)", stroke: ink(13), strokeWidth: 1 },
  sheetChosen: { fill: "var(--card)", stroke: INK_CHOSEN, strokeWidth: 1 },
  sheetDashed: { fill: "var(--card)", stroke: ink(16), strokeWidth: 1, strokeDasharray: "4 4" },
  halo: { fill: ink(5) },
  mark: { fill: INK_CHOSEN },
  bar: { fill: ink(9) },
  barSoft: { fill: ink(6) },
  slot: { fill: ink(6) },
  slotChosen: { fill: ink(10) },
  thread: { stroke: ink(13), strokeWidth: 1 },
} satisfies Record<string, CSSProperties>;

/** A rounded box whose 1px edge falls inside `x, y, w, h`. */
export const DrawingBox = ({
  x,
  y,
  w,
  h,
  r,
  style,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  style: CSSProperties;
}) => <rect x={x + 0.5} y={y + 0.5} width={w - 1} height={h - 1} rx={r - 0.5} style={style} />;

/** A line of text. */
export const DrawingBar = ({
  x,
  y,
  w,
  soft,
}: {
  x: number;
  y: number;
  w: number;
  soft?: boolean;
}) => (
  <rect
    x={x}
    y={y}
    width={w}
    height={6}
    rx={3}
    style={soft ? DRAWING_STYLES.barSoft : DRAWING_STYLES.bar}
  />
);

/** A vertical thread from one shape to the next. */
export const DrawingThread = ({ x, from, to }: { x: number; from: number; to: number }) => (
  <line x1={x + 0.5} y1={from} x2={x + 0.5} y2={to} style={DRAWING_STYLES.thread} />
);

const Drawing = ({ children, index }: { children: ReactNode; index: number }) => (
  <svg
    aria-hidden
    viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    fill="none"
    style={{ "--step-delay": `${index * STEP_DELAY_MS}ms` } as CSSProperties}
    className={`${styles.drawing} block h-auto w-full max-w-40 [&_*]:[vector-effect:non-scaling-stroke]`}
  >
    {children}
  </svg>
);

export interface HowItWorksStep {
  id: string;
  /** SVG content for a 160×96 view box, drawn with the kit above. */
  drawing: ReactNode;
  text: ReactNode;
}

export const HowItWorks = ({
  title,
  steps,
}: {
  title: string;
  steps: readonly HowItWorksStep[];
}) => (
  <section className="space-y-l">
    <h2 className="text-body-l font-medium">{title}</h2>
    <ol className="grid gap-l sm:grid-cols-3">
      {steps.map((step, index) => (
        <li key={step.id} className="flex flex-col gap-m">
          {/* The drawing on the page's muted ground: a picture, not a tile. */}
          <div className="flex justify-center bg-muted px-l py-m corner-l">
            <Drawing index={index}>{step.drawing}</Drawing>
          </div>
          <p className="text-body-m text-pretty">
            <span className="text-muted-foreground tabular-nums">{index + 1}. </span>
            {step.text}
          </p>
        </li>
      ))}
    </ol>
  </section>
);
