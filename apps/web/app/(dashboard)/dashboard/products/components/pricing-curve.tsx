"use client";

import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import { ChevronDown, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Area,
  CartesianGrid,
  ReferenceDot,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Button, Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@louez/ui";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { formatCurrency } from "@louez/utils";

import { EvilAreaChart } from "@/components/evilcharts/charts/recharts-area-chart";
import type { ChartConfig } from "@/components/evilcharts/ui/recharts-chart";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { useDurationFormat } from "./use-duration-format";
import {
  type ChartDataPoint,
  type PricingDraft,
  buildHorizonPresets,
  curveValues,
  snapTierMinutes,
  useHorizonCurve,
} from "./use-pricing-draft";

const STAIRS_PATH = "M1,21 L11,21 L11,13 L22,13 L22,6 L33,6";
const RAMP_PATH = "M1,21 L12,15 L23,10 L33,6";

/** The two calculation modes drawn as shapes, seconding their labels. */
export function ModeGlyph({ mode, className }: { mode: "whole" | "prorated"; className?: string }) {
  return (
    <svg viewBox="0 0 34 24" className={className} fill="none" aria-hidden="true">
      <path
        d={mode === "whole" ? STAIRS_PATH : RAMP_PATH}
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A sparkline of the current rates, normalised into a unit box. */
export function MiniCurve({
  values,
  className,
  filled = true,
}: {
  values: number[];
  className?: string;
  filled?: boolean;
}) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * 100;
    const y = 28 - ((value - min) / span) * 24;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={className} aria-hidden="true">
      {filled && (
        <polygon points={`0,30 ${points.join(" ")} 100,30`} fill="currentColor" opacity={0.12} />
      )}
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * The price simulation, an accordion under the calculation mode: it unfolds in
 * the card instead of floating over the rates it explains, and stays folded
 * until asked for. Inside, the horizon chips, a legend of the two lines, the
 * curve, and a fixed read-out of the price at the pointed duration.
 *
 * The chart follows the rates a beat behind (`useDeferredValue`): a keystroke
 * in the ladder lands first, the curve redraws when React has time, and a
 * newer keystroke drops a redraw still under way. Opening works the same way:
 * the panel unfolds at once around a space of the chart's size, and the chart
 * mounts in it right after.
 */
export function PricingSimulator({
  draft,
  currency,
  disabled,
  className,
}: {
  /** Kept for the callers; the accordion needs no focus hand-over. */
  autoFocus?: boolean;
  draft: PricingDraft;
  currency: string;
  disabled: boolean;
  className?: string;
}) {
  const t = useTranslations("dashboard.products.form");
  const { long } = useDurationFormat();
  const [horizon, setHorizon] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const chartShown = useDeferredValue(open);
  const presets = useMemo(
    () => buildHorizonPresets(draft.basePeriodMinutes),
    [draft.basePeriodMinutes],
  );
  const { curve, ticks } = useHorizonCurve(draft, horizon);
  const values = curveValues(draft, draft.isProrated ? "prorated" : "whole");
  const deferredCurve = useDeferredValue(curve);
  const deferredTicks = useDeferredValue(ticks);
  // The chart is memoised on what it draws; the draft's mutators are new on
  // every render, so it reaches them through a ref instead of a prop.
  const addTierRef = useRef(draft.addTier);
  useEffect(() => {
    addTierRef.current = draft.addTier;
  });
  const addTier = useCallback((minutes: number) => addTierRef.current(minutes), []);

  if (!draft.hasBaseRate) return null;

  return (
    // A light card, as the mode cards above it: blue stays for what is chosen.
    // It stands out by its picture — the merchant's own curve — not by a fill,
    // and unfolds on the same white, where the chart reads best.
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={`bg-background corner-l edge-s ${className ?? ""}`}
    >
      <CollapsibleTrigger
        data-demo-target="pricing-simulator"
        render={<button type="button" />}
        className="group hover:bg-accent/40 flex w-full items-center gap-l corner-l p-l text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24 data-[panel-open]:corner-b-zero"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-xxs">
          <span className="text-body-m font-heavy">{t("simulationTitle")}</span>
          <span className="text-muted-foreground text-body-s">{t("simulationDescription")}</span>
        </span>
        {/* The curve of the rates above, in the chart's colour: a preview of
            what unfolds. */}
        <MiniCurve
          values={values}
          className="h-9 w-24 shrink-0 max-sm:h-8 max-sm:w-16 text-brand-outremer"
        />
        <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-data-[panel-open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="space-y-m edge-t-s px-l pt-l pb-l">
          {/* Which line is which, then how far the curve looks. */}
          <div className="flex flex-wrap items-center gap-x-xl gap-y-s">
            <CurveLegend draft={draft} />
            <div className="ms-auto flex gap-xxs">
              {presets.map((preset) => {
                const isActive = preset.minutes === horizon;
                const label =
                  preset.minutes === null ? t("horizonAuto") : long(preset.count, preset.unit);
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setHorizon(preset.minutes)}
                    aria-pressed={isActive}
                    className={`h-6 corner-full px-m text-body-s transition-colors max-sm:h-9 max-sm:px-l ${
                      isActive
                        ? "bg-muted text-foreground font-medium dark:bg-primary/15"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          {chartShown ? (
            <InteractiveCurve
              curve={deferredCurve}
              ticks={deferredTicks}
              isProrated={draft.isProrated}
              basePeriodMinutes={draft.basePeriodMinutes}
              addTier={addTier}
              currency={currency}
              disabled={disabled}
            />
          ) : (
            // The chart's room (curve and read-out) while it mounts.
            <div aria-hidden className="space-y-s">
              <div style={{ height: CHART_HEIGHT }} />
              <div className="min-h-8" />
            </div>
          )}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** The chosen mode as the solid line, the other as the dashed one, by name. */
function CurveLegend({ draft }: { draft: PricingDraft }) {
  const t = useTranslations("dashboard.products.form.pricingTiers.chart");
  const active = draft.isProrated ? t("progressiveLine") : t("strictLine");
  const other = draft.isProrated ? t("strictLine") : t("progressiveLine");
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-l gap-y-xs text-body-s">
      <span className="text-foreground inline-flex items-center gap-s font-medium">
        <span aria-hidden className="w-4 edge-t-m border-brand-outremer" />
        {active}
      </span>
      <span className="inline-flex items-center gap-s">
        <span aria-hidden className="border-muted-foreground/60 w-4 edge-t-s border-dashed" />
        {other}
      </span>
    </div>
  );
}

const CHART_HEIGHT = 200;
/** The Y axis' width and the chart's right margin: the X axis' plot is what is left. */
const Y_AXIS_WIDTH = 44;
const CHART_RIGHT_MARGIN = 4;
/** An axis label's width, estimated: 11 px figures run about 6.5 px a character. */
const TICK_CHAR_WIDTH = 6.5;
const TICK_GAP = 8;

/**
 * The duration ticks that fit side by side, the last one always kept (as
 * recharts' `preserveEnd`), worked out from the chart's width and the labels'
 * length. recharts would measure each label in the DOM instead, forcing a
 * layout of the whole product page per label: that was the slow opening.
 */
function fittingTicks(
  ticks: number[],
  plotWidth: number,
  label: (minutes: number) => string,
): number[] {
  if (ticks.length < 2 || plotWidth <= 0) return ticks;
  const first = ticks[0] ?? 0;
  const span = (ticks[ticks.length - 1] ?? 0) - first || 1;
  const kept: number[] = [];
  let leftEdge = Number.POSITIVE_INFINITY;
  for (let index = ticks.length - 1; index >= 0; index -= 1) {
    const tick = ticks[index] as number;
    const x = ((tick - first) / span) * plotWidth;
    const labelWidth = label(tick).length * TICK_CHAR_WIDTH;
    // The last label is set flush right of its tick, the others centred.
    const isLast = kept.length === 0;
    const right = isLast ? x : x + labelWidth / 2;
    if (right + TICK_GAP <= leftEdge || isLast) {
      kept.unshift(tick);
      leftEdge = right - labelWidth;
    }
  }
  return kept;
}

const noGridLines = () => [];

interface AxisTickProps {
  x?: number | string;
  y?: number | string;
  index?: number;
  payload?: { value?: unknown };
}

interface DotViewBox {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

/**
 * A chart label as a bare SVG `<text>`. recharts' own `Text` measures every
 * word in the DOM to wrap it, a forced layout of the whole page each: these
 * labels are one short word and never wrap.
 */
function PlainLabel({
  x,
  y,
  anchor,
  baseline,
  size,
  children,
}: {
  x?: number | string;
  y?: number | string;
  anchor: "start" | "middle" | "end";
  baseline: "hanging" | "middle" | "alphabetic";
  size: number;
  children: string;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      dominantBaseline={baseline}
      fontSize={size}
      fill="var(--muted-foreground)"
    >
      {children}
    </text>
  );
}

/** A rate's price beside its dot, placed as recharts' label positions would. */
function DotLabel({
  viewBox,
  position,
  offset,
  children,
}: {
  viewBox?: DotViewBox;
  position: "top" | "right" | "insideTopLeft";
  offset: number;
  children: string;
}) {
  const { x = 0, y = 0, width = 0, height = 0 } = viewBox ?? {};
  const placed =
    position === "top"
      ? { x: x + width / 2, y: y - offset, anchor: "middle", baseline: "alphabetic" }
      : position === "right"
        ? { x: x + width + offset, y: y + height / 2, anchor: "start", baseline: "middle" }
        : { x: x + offset, y: y + offset, anchor: "start", baseline: "hanging" };
  return (
    <PlainLabel
      x={placed.x}
      y={placed.y}
      anchor={placed.anchor as "start" | "middle" | "end"}
      baseline={placed.baseline as "hanging" | "middle" | "alphabetic"}
      size={10}
    >
      {children}
    </PlainLabel>
  );
}

/** The element's width, followed with a ResizeObserver (no layout read of its own). */
function useObservedWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const InteractiveCurve = memo(function InteractiveCurve({
  curve,
  ticks,
  isProrated,
  basePeriodMinutes,
  addTier,
  currency,
  disabled,
  height = CHART_HEIGHT,
}: {
  curve: ChartDataPoint[];
  ticks: number[];
  isProrated: boolean;
  basePeriodMinutes: number;
  addTier: (minutes: number) => void;
  currency: string;
  disabled: boolean;
  height?: number;
}) {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.products.form");
  const tChart = useTranslations("dashboard.products.form.pricingTiers.chart");
  const { short: shortWithWeeks } = useDurationFormat();
  // Days on the axis and the read-out: « 7 j », as the ladder's « 7 jours ».
  const short = (minutes: number) => shortWithWeeks(minutes, { weeks: false });
  const isMobile = useIsMobile();
  // The point the read-out shows: hovered with a mouse, tapped on a phone.
  const [pointed, setPointed] = useState<ChartDataPoint | null>(null);
  const activeKey = isProrated ? "progressiveTotal" : "strictTotal";
  const shadowKey = isProrated ? "strictTotal" : "progressiveTotal";
  // Outremer, the charts' colour (Evil Charts paints the line from CHART_CONFIG).
  const activeColor = "var(--brand-outremer)";
  const [chartRef, chartWidth] = useObservedWidth<HTMLDivElement>();
  const xTicks = fittingTicks(ticks, chartWidth - Y_AXIS_WIDTH - CHART_RIGHT_MARGIN, short);

  const handleClick = useCallback(
    (state: { activeLabel?: unknown; activePayload?: Array<{ payload?: ChartDataPoint }> }) => {
      if (disabled) return;
      const minutes =
        typeof state?.activeLabel === "number"
          ? state.activeLabel
          : state?.activePayload?.[0]?.payload?.durationMinutes;
      if (typeof minutes !== "number" || minutes <= basePeriodMinutes) return;
      addTier(minutes);
    },
    [disabled, basePeriodMinutes, addTier],
  );

  // The chart hands over the duration under the pointer as its label.
  const pointOf = (state: { activeLabel?: unknown }) => {
    const minutes = Number(state?.activeLabel);
    return curve.find((point) => point.durationMinutes === minutes) ?? null;
  };
  // Where a tier added here would land (rounded as on a click), if it is new.
  const tierAt = (point: ChartDataPoint) => {
    const minutes = snapTierMinutes(point.durationMinutes);
    // Every rate is an anchor of the curve.
    const taken = curve.some((anchor) => anchor.isTierAnchor && anchor.durationMinutes === minutes);
    return !disabled && !taken && minutes > basePeriodMinutes ? minutes : null;
  };
  const otherLabel = isProrated ? tChart("strictLine") : tChart("progressiveLine");

  const compactPrice = (value: number) =>
    formatCurrency(value, currency, formatLocale).replace(/[.,]00(?!\d)/, "");

  // Round price steps reaching just past the highest price, so the top of the
  // chart is the curve, not an empty band (450 €, not 600 €, for 448 €).
  const priceTicks = niceTicks(
    Math.max(0, ...curve.map((point) => Math.max(point.strictTotal, point.progressiveTotal))),
  );
  const lastMinutes = curve[curve.length - 1]?.durationMinutes ?? 0;
  const firstMinutes = curve[0]?.durationMinutes ?? 0;

  if (curve.length === 0) return null;

  return (
    <div className="space-y-s">
      {/* No focus box on the chart after a tap: the guide line and the read-out show the point. */}
      <div
        ref={chartRef}
        className="w-full cursor-crosshair [&_.recharts-surface]:outline-none [&_.recharts-wrapper]:outline-none"
        style={{ height }}
      >
        <EvilAreaChart
          // Spread into plain rows: the chart takes records, not the point interface.
          data={curve.map((point) => ({ ...point }))}
          config={CHART_CONFIG}
          className="aspect-auto h-full"
          chartProps={{
            margin: { top: 18, right: CHART_RIGHT_MARGIN, left: 0, bottom: 0 },
            onMouseMove: (state) => {
              if (!isMobile) setPointed(pointOf(state));
            },
            onMouseLeave: () => {
              if (!isMobile) setPointed(null);
            },
            // A tap only reads on a phone (the read-out then offers to add a
            // tier); with a mouse, a click adds one where it lands, as before.
            onClick: (state) => {
              if (isMobile) setPointed(pointOf(state));
              else handleClick(state);
            },
          }}
        >
          {/* The grid's lines placed here, at the price ticks: left to
              itself, recharts lays the axes' labels out again to find them,
              measuring each one in the DOM. */}
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="var(--border)"
            vertical={false}
            verticalCoordinatesGenerator={noGridLines}
            horizontalCoordinatesGenerator={({ offset }) => {
              const top = priceTicks[priceTicks.length - 1] || 1;
              const plotTop = offset.top ?? 0;
              const plotHeight = offset.height ?? 0;
              return priceTicks.map((tick) => plotTop + plotHeight * (1 - tick / top));
            }}
          />
          <XAxis
            dataKey="durationMinutes"
            type="number"
            domain={["dataMin", "dataMax"]}
            ticks={xTicks}
            // Every tick given is drawn: they are already the ones that fit.
            interval={0}
            // The last duration ends on the chart's right edge, not across it.
            tick={(props: AxisTickProps) => (
              <PlainLabel
                x={props.x}
                y={props.y}
                anchor={props.index === xTicks.length - 1 ? "end" : "middle"}
                baseline="hanging"
                size={11}
              >
                {short(Number(props.payload?.value))}
              </PlainLabel>
            )}
            tickLine={false}
            axisLine={false}
            height={20}
          />
          <YAxis
            domain={[0, priceTicks[priceTicks.length - 1] ?? "auto"]}
            ticks={priceTicks}
            tick={(props: AxisTickProps) => (
              <PlainLabel x={props.x} y={props.y} anchor="end" baseline="middle" size={11}>
                {compactPrice(Number(props.payload?.value))}
              </PlainLabel>
            )}
            tickLine={false}
            axisLine={false}
            interval={0}
            width={Y_AXIS_WIDTH}
          />
          {/* The guide line only: the price reads in the fixed line under the chart. */}
          <RechartsTooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            content={() => null}
          />
          {/* The mode you did not pick stays as a ghost, so the two are comparable. */}
          <Area
            // Whole periods jump from one price to the next; prorata runs straight.
            type={isProrated ? "stepBefore" : "linear"}
            dataKey={shadowKey}
            stroke="var(--muted-foreground)"
            strokeOpacity={0.35}
            strokeWidth={1.25}
            strokeDasharray="5 3"
            fillOpacity={0}
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
          <EvilAreaChart.Area
            key={activeKey}
            dataKey={activeKey}
            curveType={isProrated ? "linear" : "stepBefore"}
            strokeVariant="solid"
            strokeWidth={2.25}
          >
            <EvilAreaChart.ActiveDot variant="border" />
          </EvilAreaChart.Area>
          {curve
            .filter((point) => point.isTierAnchor)
            .map((point) => {
              // The leftmost anchor sits against the Y axis: a centred label
              // above it spills over the price ticks, so it leans right instead.
              const isFirst = point.durationMinutes === curve[0]?.durationMinutes;
              // In whole periods the line climbs straight up from each rate:
              // a label above it sits on that riser, so it goes to its right,
              // under the next step — unless the rate ends the chart.
              const nearEnd =
                lastMinutes > firstMinutes &&
                (point.durationMinutes - firstMinutes) / (lastMinutes - firstMinutes) > 0.88;
              const besideStep = !isProrated && !nearEnd;
              return (
                <ReferenceDot
                  key={point.durationMinutes}
                  x={point.durationMinutes}
                  y={point[activeKey]}
                  r={4.5}
                  fill={activeColor}
                  stroke="var(--background)"
                  strokeWidth={2}
                  label={(props: { viewBox?: DotViewBox }) => (
                    <DotLabel
                      viewBox={props.viewBox}
                      position={besideStep ? "right" : isFirst ? "insideTopLeft" : "top"}
                      offset={besideStep ? 8 : isFirst ? 10 : 7}
                    >
                      {compactPrice(point[activeKey])}
                    </DotLabel>
                  )}
                />
              );
            })}
        </EvilAreaChart>
      </div>
      {/* A fixed read-out instead of a floating bubble: steady under the
          pointer, and readable on a phone where nothing hovers. */}
      <div
        aria-live="polite"
        className="flex min-h-8 flex-wrap items-center gap-x-m gap-y-xs text-body-s"
      >
        {pointed ? (
          <>
            <span className="tabular-nums">
              <span className="font-medium">{short(pointed.durationMinutes)}</span>
              <span className="text-muted-foreground/85 mx-s">→</span>
              <span className="font-heavy">
                {formatCurrency(pointed[activeKey], currency, formatLocale)}
              </span>
            </span>
            <span className="text-muted-foreground tabular-nums">
              · {otherLabel} {formatCurrency(pointed[shadowKey], currency, formatLocale)}
            </span>
            {isMobile && tierAt(pointed) !== null && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-primary hover:text-primary -me-l ms-auto h-9"
                onClick={() => addTier(pointed.durationMinutes)}
              >
                <Plus data-slot="icon" className="size-4" />
                {t("addRate")} · {short(tierAt(pointed) ?? pointed.durationMinutes)}
              </Button>
            )}
          </>
        ) : (
          !disabled &&
          !isMobile && (
            <span className="text-muted-foreground flex items-center gap-s">
              <Plus className="h-3 w-3 shrink-0" />
              {t("simulationHint")}
            </span>
          )
        )}
      </div>
    </div>
  );
});

/** Both modes in Outremer: only the chosen one is painted, the other is a ghost. */
const CURVE_COLOR = { light: ["var(--brand-outremer)"], dark: ["var(--brand-outremer)"] };
const CHART_CONFIG = {
  strictTotal: { colors: CURVE_COLOR },
  progressiveTotal: { colors: CURVE_COLOR },
} satisfies ChartConfig;

/** 0 and round steps (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 × 10ⁿ) up to just past `max`, about 3 of them. */
function niceTicks(max: number): number[] {
  if (!(max > 0)) return [0];
  const raw = max / 3;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
      .map((factor) => factor * magnitude)
      .find((value) => value >= raw) ?? 10 * magnitude;
  const ticks = [0];
  while (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}
