import { type CSSProperties, useId } from "react";

import { cn } from "@louez/utils";

import { CIELS, type Ciel } from "@/lib/matieres/ciels";

const WIDTH = 56;
const HEIGHT = 20;
/** Room for the stroke and the end dot at the edges. */
const INSET = 2.5;
const BASELINE = HEIGHT - INSET;

interface MonthSparklineProps {
  /**
   * The figure's running total, one point per day of the month so far: the
   * last point is the figure shown beside the line.
   */
  series: readonly number[];
  /** One hue per figure: the sky's first tone by day, its light at night. */
  ciel: Ciel;
  className?: string;
}

/**
 * A small line under a soft fill beside a figure of the month, drawn from the
 * figure's real running total: the 1st on the left, today on the right, the
 * height scaled to the line's own highest point. A month still at zero is a
 * flat line on the baseline with no fill; a single sale or booking is a step.
 * The segments are straight, so the line never overshoots the figures the way
 * a smoothed curve would. On the 1st, with one day only, the line is flat.
 */
export const MonthSparkline = ({ series, ciel, className }: MonthSparklineProps) => {
  // React's ids carry characters a `url(#…)` reference does not take.
  const gradientId = `spark-${useId().replace(/[^\w-]/g, "")}`;
  const [day, light] = CIELS[ciel].palette;
  // One day draws as a level line across the whole width.
  const values = series.length > 1 ? series : [series[0] ?? 0, series[0] ?? 0];
  const max = Math.max(0, ...values);
  const points = values.map((value, i): [number, number] => [
    INSET + (i / (values.length - 1)) * (WIDTH - INSET * 2),
    max > 0 ? BASELINE - (Math.max(0, value) / max) * (HEIGHT - INSET * 2) : BASELINE,
  ]);
  const line = points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");
  const [endX, endY] = points[points.length - 1]!;
  const area = `${line} L${endX.toFixed(2)},${HEIGHT} L${points[0]![0].toFixed(2)},${HEIGHT} Z`;

  return (
    <svg
      aria-hidden
      data-month-sparkline
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      style={{ "--spark-day": day, "--spark-night": light } as CSSProperties}
      className={cn(
        "shrink-0 overflow-visible text-(--spark-day) dark:text-(--spark-night)",
        className,
      )}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity={0.22} />
          <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
        </linearGradient>
      </defs>
      {/* Nothing yet this month: no fill under the baseline line. */}
      {max > 0 && <path d={area} fill={`url(#${gradientId})`} />}
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={endX} cy={endY} r={1.75} fill="currentColor" />
    </svg>
  );
};
