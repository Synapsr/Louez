import type { CSSProperties } from "react";

import { cn } from "@louez/utils";

import { CIELS, type Ciel } from "@/lib/matieres/ciels";

/**
 * The small charts beside the product's figures, drawn like the home's month
 * sparklines (MonthSparkline): one sky's hue per figure, its first tone by day
 * and its light at night, a soft fill, nothing to read but a shape. The
 * figure stays the thing to read; each chart says in words what it draws
 * (its `label`, for screen readers and on hover).
 */

/** One box for every chart, so the four line up. */
export const FIGURE_CHART_WIDTH = 84;
export const FIGURE_CHART_HEIGHT = 30;

const cielStyle = (ciel: Ciel) => {
  const [day, light] = CIELS[ciel].palette;
  return { "--chart-day": day, "--chart-night": light } as CSSProperties;
};

const chartClass = "shrink-0 overflow-visible text-(--chart-day) dark:text-(--chart-night)";

interface ChartFrameProps {
  label: string;
  ciel: Ciel;
  className?: string;
  children: React.ReactNode;
}

const ChartFrame = ({ label, ciel, className, children }: ChartFrameProps) => (
  <svg
    role="img"
    aria-label={label}
    viewBox={`0 0 ${FIGURE_CHART_WIDTH} ${FIGURE_CHART_HEIGHT}`}
    width={FIGURE_CHART_WIDTH}
    height={FIGURE_CHART_HEIGHT}
    style={cielStyle(ciel)}
    className={cn(chartClass, className)}
  >
    <title>{label}</title>
    {children}
  </svg>
);

/** Bars, one per week, the current one (last) in full tone. */
export const FigureWeekBars = ({
  values,
  label,
  ciel,
  className,
}: {
  values: readonly number[];
  label: string;
  ciel: Ciel;
  className?: string;
}) => {
  const max = Math.max(0, ...values);
  const gap = 2;
  const barWidth = (FIGURE_CHART_WIDTH - gap * (values.length - 1)) / Math.max(1, values.length);
  return (
    <ChartFrame label={label} ciel={ciel} className={className}>
      {values.map((value, index) => {
        // An empty week keeps a tick on the baseline, so the weeks still count.
        const height =
          max > 0 && value > 0 ? Math.max(3, (value / max) * FIGURE_CHART_HEIGHT) : 1.5;
        const isLast = index === values.length - 1;
        return (
          <rect
            key={index}
            x={index * (barWidth + gap)}
            y={FIGURE_CHART_HEIGHT - height}
            width={barWidth}
            height={height}
            rx={Math.min(1.5, barWidth / 2)}
            fill="currentColor"
            fillOpacity={value === 0 ? 0.25 : isLast ? 1 : 0.45}
          />
        );
      })}
    </ChartFrame>
  );
};

/** A level: the share of capacity used, on a track of the whole. */
export const FigureMeter = ({
  rate,
  label,
  ciel,
  className,
}: {
  /** In [0, 1]. */
  rate: number;
  label: string;
  ciel: Ciel;
  className?: string;
}) => {
  const height = 6;
  const y = FIGURE_CHART_HEIGHT - height;
  const filled = Math.max(0, Math.min(1, rate)) * FIGURE_CHART_WIDTH;
  return (
    <ChartFrame label={label} ciel={ciel} className={className}>
      <rect
        x={0}
        y={y}
        width={FIGURE_CHART_WIDTH}
        height={height}
        rx={height / 2}
        fill="currentColor"
        fillOpacity={0.18}
      />
      {/* Anything used shows, however little: at least the bar's own round end. */}
      {rate > 0 ? (
        <rect
          x={0}
          y={y}
          width={Math.max(height, filled)}
          height={height}
          rx={height / 2}
          fill="currentColor"
        />
      ) : null}
    </ChartFrame>
  );
};

/**
 * The stock, one cell per unit (a single bar for a large stock): out now in
 * full tone, those held by a downtime barely tinted, the rest as a soft fill.
 */
export const FigureUnits = ({
  total,
  out,
  unavailable = 0,
  label,
  ciel,
  className,
}: {
  total: number;
  out: number;
  unavailable?: number;
  label: string;
  ciel: Ciel;
  className?: string;
}) => {
  const height = 12;
  const y = FIGURE_CHART_HEIGHT - height;
  const outCount = Math.max(0, Math.min(total, out));
  const downCount = Math.max(0, Math.min(total - outCount, unavailable));
  const opacityFor = (index: number) =>
    index < outCount ? 1 : index < outCount + downCount ? 0.08 : 0.22;

  if (total <= 24) {
    const gap = 2;
    const cellWidth = (FIGURE_CHART_WIDTH - gap * (total - 1)) / Math.max(1, total);
    return (
      <ChartFrame label={label} ciel={ciel} className={className}>
        {Array.from({ length: total }, (_, index) => (
          <rect
            key={index}
            x={index * (cellWidth + gap)}
            y={y}
            width={cellWidth}
            height={height}
            rx={Math.min(2, cellWidth / 2)}
            fill="currentColor"
            fillOpacity={opacityFor(index)}
          />
        ))}
      </ChartFrame>
    );
  }

  const outWidth = (outCount / total) * FIGURE_CHART_WIDTH;
  return (
    <ChartFrame label={label} ciel={ciel} className={className}>
      <rect
        x={0}
        y={y}
        width={FIGURE_CHART_WIDTH}
        height={height}
        rx={2}
        fill="currentColor"
        fillOpacity={0.22}
      />
      {outCount > 0 ? (
        <rect
          x={0}
          y={y}
          width={Math.max(2, outWidth)}
          height={height}
          rx={2}
          fill="currentColor"
        />
      ) : null}
    </ChartFrame>
  );
};
