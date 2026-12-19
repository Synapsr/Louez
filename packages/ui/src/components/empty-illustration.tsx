import type { CSSProperties, ReactNode } from "react";

import { cn } from "@louez/utils";

/**
 * The line drawings of the empty states: a few of the app's own pieces (a
 * request row with its 4:3 photo, the week strip and the day's agenda, the
 * month), drawn as quiet skeletons on a grid that fades out. One piece is
 * put forward in ink (softened to 78 %), the way the sidebar marks its
 * current page; its count stays in Outremer, like the sidebar's counters.
 * The others step back as they go down.
 *
 * Drawn at 1:1 (360 × 225, one unit a pixel), every 1px edge on a half
 * pixel, so it stays sharp at 1x and 2x: sized for the home's large empty
 * cards, redrawn at that size rather than scaled. The grid continues the
 * drawing: its columns run on from the pieces' sides and the thread (half a
 * row apart), its lines from the top of each row (60 apart).
 * Tokens only (ink, card, Outremer), so it follows the mode. Decorative:
 * hidden from assistive tech, the title next to it says the state.
 */

export type EmptyIllustrationVariant =
  | "requests"
  | "day"
  | "calendar"
  | "list"
  | "customers"
  | "promoCodes"
  | "referrals"
  | "conversations"
  | "partners"
  | "chart"
  | "assistants"
  | "checks"
  | "invoices"
  | "reservations"
  | "loadError"
  | "share"
  | "product"
  | "payment"
  | "units"
  | "planning"
  | "activity"
  | "accessories";

const WIDTH = 360;
const HEIGHT = 225;
/** The width of a row, and of every piece: two columns of the grid. */
const ROW = { x: 90, width: 180, height: 45, radius: 12, inset: 9 } as const;
/** The gap between two stacked pieces, crossed by the thread. */
const GAP = 15;
/** Where the first piece starts: on the first line of the grid. */
const TOP = 30;
/** How far down the stack each piece steps back. */
const FADE = [1, 0.64, 0.4] as const;
/**
 * The grid's 1px lines, on the drawing's own edges: the pieces' sides and
 * the thread, half a row apart, and the top of each row (the last one
 * closes the field, on the month's bottom edge). The lines run out to the
 * sides and fade there.
 */
const GRID = {
  columns: [ROW.x + 0.5, ROW.x + ROW.width / 2 + 0.5, ROW.x + ROW.width - 0.5],
  lines: [TOP + 0.5, TOP + 60.5, TOP + 120.5, TOP + 179.5],
} as const;

const ink = (percent: number) => `color-mix(in oklab, var(--foreground) ${percent}%, transparent)`;
/** The piece put forward: the ink softened a touch, so it leads without shouting. */
const INK_CHOSEN = ink(78);

const S = {
  sheet: { fill: "var(--card)", stroke: ink(13), strokeWidth: 1 },
  sheetDashed: { fill: "var(--card)", stroke: ink(16), strokeWidth: 1, strokeDasharray: "4 4" },
  /** The piece put forward: in ink, like the sidebar's current page. */
  sheetChosen: { fill: "var(--card)", stroke: INK_CHOSEN, strokeWidth: 1 },
  halo: { fill: ink(5) },
  /** A chosen piece inside another: tinted, no halo to crowd its container. */
  cellChosen: { fill: ink(6), stroke: INK_CHOSEN, strokeWidth: 1 },
  /** What the chosen piece carries (the chosen day's date, its dot). */
  mark: { fill: INK_CHOSEN },
  bar: { fill: ink(9) },
  barSoft: { fill: ink(6) },
  slot: { fill: ink(6) },
  slotChosen: { fill: ink(10) },
  cell: { fill: ink(4) },
  thread: { stroke: ink(13), strokeWidth: 1 },
} satisfies Record<string, CSSProperties>;

/** A rounded box whose 1px edge falls inside `x, y, w, h`. */
const Box = ({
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

type Slot = "photo" | "icon" | "avatar";

/** A grey text line. */
const Bar = ({ x, y, w, soft }: { x: number; y: number; w: number; soft?: boolean }) => (
  <rect x={x} y={y} width={w} height={6} rx={3} style={soft ? S.barSoft : S.bar} />
);

/** The thread between two stacked pieces, down the middle. */
const Thread = ({ x, from, to }: { x: number; from: number; to: number }) => (
  <line x1={x + 0.5} y1={from} x2={x + 0.5} y2={to} style={S.thread} />
);

/**
 * The card's own ground under the whole stack, gaps included: the grid
 * stops at its sides, and only the thread crosses from row to row.
 */
const Ground = ({ y, rows }: { y: number; rows: number }) => (
  <rect
    x={ROW.x}
    y={y}
    width={ROW.width}
    height={rows * ROW.height + (rows - 1) * GAP}
    style={{ fill: "var(--card)" }}
  />
);

/** The Outremer count that caps a highlighted piece, on its top right corner. */
const Count = ({ cx, cy }: { cx: number; cy: number }) => (
  <g>
    <circle cx={cx} cy={cy} r={10.5} style={{ fill: "var(--card)" }} />
    <circle cx={cx} cy={cy} r={8.5} style={{ fill: "var(--info)" }} />
    <text
      x={cx}
      y={cy}
      dy="0.35em"
      textAnchor="middle"
      style={{ fill: "var(--info-foreground)", fontSize: 10.5, fontWeight: 700 }}
    >
      1
    </text>
  </g>
);

/**
 * One row of a list: the leading slot (a 4:3 photo, a square icon, or a
 * customer's round avatar), two lines of text at its height, and, for a
 * request, its amount at the end.
 */
const Row = ({
  y,
  chosen,
  slot,
  amount,
}: {
  y: number;
  chosen?: boolean;
  slot: Slot;
  amount?: boolean;
}) => {
  const { x, width, height, radius, inset } = ROW;
  const slotH = height - inset * 2;
  // A 4:3 photo, the way products show everywhere; an icon is square.
  const slotW = slot === "photo" ? (slotH * 4) / 3 : slotH;
  const text = x + inset + slotW + 12;
  return (
    <g>
      {chosen ? (
        <rect
          x={x - 3}
          y={y - 3}
          width={width + 6}
          height={height + 6}
          rx={radius + 3}
          style={S.halo}
        />
      ) : null}
      <Box x={x} y={y} w={width} h={height} r={radius} style={chosen ? S.sheetChosen : S.sheet} />
      {/* Concentric: the row's radius less its inset, never under 3. */}
      <rect
        x={x + inset}
        y={y + inset}
        width={slotW}
        height={slotH}
        // A customer's avatar is round; otherwise concentric with the row.
        rx={slot === "avatar" ? slotH / 2 : Math.max(radius - inset, 3)}
        style={chosen ? S.slotChosen : S.slot}
      />
      <Bar x={text} y={y + 13} w={slot === "photo" ? 60 : 70} />
      <Bar x={text} y={y + 25} w={slot === "photo" ? 40 : 45} soft />
      {amount ? <Bar x={x + width - inset - 21} y={y + 13} w={21} soft /> : null}
    </g>
  );
};

/**
 * Three rows stacked on a thread, the first one put forward, with the
 * Outremer count of what waits (left out where nothing waits, as for
 * customers).
 */
const Stack = ({
  slot,
  amount,
  count = true,
}: {
  slot: Slot;
  amount?: boolean;
  count?: boolean;
}) => {
  const top = TOP;
  const step = ROW.height + GAP;
  const threadX = ROW.x + ROW.width / 2;
  return (
    <g>
      <Ground y={top} rows={FADE.length} />
      {FADE.map((opacity, index) => {
        const y = top + index * step;
        return (
          <g key={y} opacity={opacity}>
            {index > 0 ? <Thread x={threadX} from={y - GAP} to={y} /> : null}
            <Row y={y} chosen={index === 0} slot={slot} amount={amount} />
          </g>
        );
      })}
      {count ? <Count cx={ROW.x + ROW.width - 3} cy={top + 3} /> : null}
    </g>
  );
};

/**
 * One promo code as a coupon: its code in a dashed chip, a perforation with
 * a notch at each edge, and the discount past it.
 */
const Coupon = ({ y, chosen }: { y: number; chosen?: boolean }) => {
  const { x, width, height, radius, inset } = ROW;
  const edge = chosen ? S.sheetChosen : S.sheet;
  // The perforation, near the end, on a half pixel.
  const cut = x + width - 54.5;
  const notch = 5;
  const chipH = height - inset * 2;
  return (
    <g>
      {chosen ? (
        <rect
          x={x - 3}
          y={y - 3}
          width={width + 6}
          height={height + 6}
          rx={radius + 3}
          style={S.halo}
        />
      ) : null}
      <Box x={x} y={y} w={width} h={height} r={radius} style={edge} />
      {/* The notches: an arc into each edge, the card's ground over the edge line. */}
      {[y + 0.5, y + height - 0.5].map((cy) => (
        <g key={cy}>
          <circle cx={cut} cy={cy} r={notch} style={{ ...edge, fill: "var(--card)" }} />
          <rect
            x={cut - notch - 1}
            y={cy < y + height / 2 ? cy - notch - 1 : cy - 1}
            width={notch * 2 + 2}
            height={notch + 2}
            style={{ fill: "var(--card)" }}
          />
        </g>
      ))}
      <line
        x1={cut}
        y1={y + notch + 3}
        x2={cut}
        y2={y + height - notch - 3}
        style={{ stroke: chosen ? INK_CHOSEN : ink(16), strokeWidth: 1, strokeDasharray: "3 3" }}
      />
      {/* The code, in its dashed chip: concentric with the coupon. */}
      <Box
        x={x + inset}
        y={y + inset}
        w={96}
        h={chipH}
        r={Math.max(radius - inset, 3)}
        style={chosen ? { ...S.sheetDashed, fill: ink(4), stroke: INK_CHOSEN } : S.sheetDashed}
      />
      <Bar x={x + inset + 12} y={y + height / 2 - 3} w={72} />
      {/* The discount. */}
      <Bar x={cut + 16} y={y + height / 2 - 3} w={22} soft={!chosen} />
    </g>
  );
};

/** Three coupons stacked on a thread, the first one put forward. */
const Coupons = () => {
  const step = ROW.height + GAP;
  const threadX = ROW.x + ROW.width / 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      {FADE.map((opacity, index) => {
        const y = TOP + index * step;
        return (
          <g key={y} opacity={opacity}>
            {index > 0 ? <Thread x={threadX} from={y - GAP} to={y} /> : null}
            <Coupon y={y} chosen={index === 0} />
          </g>
        );
      })}
    </g>
  );
};

/**
 * A shop as a half-width card: its square icon and two lines. A shop still
 * to come is dashed.
 */
const Shop = ({ x, y, dashed }: { x: number; y: number; dashed?: boolean }) => {
  const { height, radius, inset } = ROW;
  const width = (ROW.width - 12) / 2;
  const slot = height - inset * 2;
  const text = x + inset + slot + 8;
  return (
    <g>
      <Box x={x} y={y} w={width} h={height} r={radius} style={dashed ? S.sheetDashed : S.sheet} />
      <rect
        x={x + inset}
        y={y + inset}
        width={slot}
        height={slot}
        rx={Math.max(radius - inset, 3)}
        style={S.slot}
      />
      <Bar x={text} y={y + 13} w={30} />
      <Bar x={text} y={y + 25} w={20} soft />
    </g>
  );
};

/**
 * Referrals: the store in ink at the top, its thread branching down to the
 * shops it brought (one landed, one on its way with the Outremer count),
 * fading as they go.
 */
const Referrals = () => {
  const step = ROW.height + GAP;
  const half = (ROW.width - 12) / 2;
  const left = ROW.x;
  const right = ROW.x + ROW.width - half;
  const centers = [left + half / 2, right + half / 2];
  const fork = TOP + ROW.height + GAP / 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      <Row y={TOP} chosen slot="icon" />
      <g opacity={FADE[1]}>
        <line
          x1={ROW.x + ROW.width / 2 + 0.5}
          y1={TOP + ROW.height}
          x2={ROW.x + ROW.width / 2 + 0.5}
          y2={fork}
          style={S.thread}
        />
        <line
          x1={centers[0]}
          y1={fork + 0.5}
          x2={centers[1] + 1}
          y2={fork + 0.5}
          style={S.thread}
        />
        {centers.map((cx) => (
          <Thread key={cx} x={cx} from={fork} to={TOP + step} />
        ))}
        <Shop x={left} y={TOP + step} />
        <Shop x={right} y={TOP + step} dashed />
      </g>
      <g opacity={FADE[2]}>
        {centers.map((cx) => (
          <Thread key={cx} x={cx} from={TOP + step + ROW.height} to={TOP + step * 2} />
        ))}
        <Shop x={left} y={TOP + step * 2} dashed />
        <Shop x={right} y={TOP + step * 2} dashed />
      </g>
      <Count cx={right + half - 3} cy={TOP + step + 3} />
    </g>
  );
};

/**
 * A booking as a half-width card: its 4:3 photo and two lines.
 */
const Booking = ({ x, y }: { x: number; y: number }) => {
  const { height, radius, inset } = ROW;
  const width = (ROW.width - 12) / 2;
  const photoH = height - inset * 2;
  const photoW = (photoH * 4) / 3;
  const text = x + inset + photoW + 8;
  return (
    <g>
      <Box x={x} y={y} w={width} h={height} r={radius} style={S.sheet} />
      <rect
        x={x + inset}
        y={y + inset}
        width={photoW}
        height={photoH}
        rx={Math.max(radius - inset, 3)}
        style={S.slot}
      />
      <Bar x={text} y={y + 13} w={22} />
      <Bar x={text} y={y + 25} w={15} soft />
    </g>
  );
};

/**
 * Partners: the partner in ink at the top, its QR code at the end of the
 * row; its thread branches down to the bookings its link brought, and they
 * meet again on the month's line, what the store owes it.
 */
const Partners = () => {
  const { x, width, height, radius, inset } = ROW;
  const step = height + GAP;
  const half = (width - 12) / 2;
  const right = x + width - half;
  const centers = [x + half / 2, right + half / 2];
  const middle = x + width / 2;
  const fork = TOP + height + GAP / 2;
  const join = TOP + step + height + GAP / 2;
  const qr = height - inset * 2;
  const qrX = x + width - inset - qr;
  const total = TOP + step * 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      <Row y={TOP} chosen slot="icon" />
      {/* The partner's QR code: its frame and three corner marks. */}
      <Box x={qrX} y={TOP + inset} w={qr} h={qr} r={Math.max(radius - inset, 3)} style={S.sheet} />
      {[
        [qrX + 5, TOP + inset + 5],
        [qrX + qr - 12, TOP + inset + 5],
        [qrX + 5, TOP + inset + qr - 12],
      ].map(([markX, markY]) => (
        <rect
          key={`${markX}-${markY}`}
          x={markX}
          y={markY}
          width={7}
          height={7}
          rx={1.5}
          style={S.mark}
        />
      ))}
      <rect x={qrX + qr - 11} y={TOP + inset + qr - 11} width={5} height={5} rx={1} style={S.bar} />
      <g opacity={FADE[1]}>
        <Thread x={middle} from={TOP + height} to={fork} />
        <line
          x1={centers[0]}
          y1={fork + 0.5}
          x2={centers[1] + 1}
          y2={fork + 0.5}
          style={S.thread}
        />
        {centers.map((cx) => (
          <Thread key={cx} x={cx} from={fork} to={TOP + step} />
        ))}
        <Booking x={x} y={TOP + step} />
        <Booking x={right} y={TOP + step} />
      </g>
      <g opacity={FADE[2]}>
        {centers.map((cx) => (
          <Thread key={cx} x={cx} from={TOP + step + height} to={join} />
        ))}
        <line
          x1={centers[0]}
          y1={join + 0.5}
          x2={centers[1] + 1}
          y2={join + 0.5}
          style={S.thread}
        />
        <Thread x={middle} from={join} to={total} />
        {/* The month's line: its label, and what the store owes at the end. */}
        <Box x={x} y={total} w={width} h={height} r={radius} style={S.sheet} />
        <Bar x={x + inset + 3} y={total + 13} w={60} />
        <Bar x={x + inset + 3} y={total + 25} w={40} soft />
        <Bar x={x + width - inset - 3 - 36} y={total + 19} w={36} />
      </g>
    </g>
  );
};

/**
 * The week strip as a row of days, the chosen one in ink with an empty
 * dot (nothing on it), and under it the day's agenda: empty slots hanging
 * on the day's thread.
 */
const Day = () => {
  const { x, width, height, radius } = ROW;
  const cells = 5;
  // The days sit in the strip with one inset all round, each on whole pixels.
  const inset = 8;
  const cellW = (width - inset * 2) / cells;
  const cellH = height - inset * 2;
  const edge = (index: number) => Math.round(x + inset + index * cellW);
  const top = TOP;
  const chosen = 2;
  const step = height + GAP;
  const center = Math.round((edge(chosen) + edge(chosen + 1)) / 2);
  return (
    <g>
      <Ground y={top} rows={FADE.length} />
      <Box x={x} y={top} w={width} h={height} r={radius} style={S.sheet} />
      {Array.from({ length: cells }, (_, index) => {
        const cellX = edge(index);
        const mid = Math.round((cellX + edge(index + 1)) / 2);
        const isChosen = index === chosen;
        // Concentric: the strip's radius less its inset.
        const r = Math.max(radius - inset, 3);
        return (
          <g key={index}>
            {isChosen ? (
              <Box
                x={cellX}
                y={top + inset}
                w={edge(index + 1) - cellX}
                h={cellH}
                r={r}
                style={S.cellChosen}
              />
            ) : null}
            {/* The weekday, the date, and a dot when something is on. */}
            <rect
              x={mid - 6}
              y={top + inset + 6}
              width={12}
              height={3}
              rx={1.5}
              style={S.barSoft}
            />
            <rect
              x={mid - 6}
              y={top + inset + 12}
              width={12}
              height={6}
              rx={3}
              style={isChosen ? S.mark : S.bar}
            />
            {isChosen ? (
              <circle
                cx={mid}
                cy={top + inset + 23}
                r={2}
                style={{ fill: "none", stroke: INK_CHOSEN, strokeWidth: 1 }}
              />
            ) : index === 1 || index === 4 ? (
              <circle cx={mid} cy={top + inset + 23} r={2} style={S.bar} />
            ) : null}
          </g>
        );
      })}
      {FADE.slice(1).map((opacity, index) => {
        const y = top + (index + 1) * step;
        return (
          <g key={y} opacity={opacity}>
            <Thread x={center} from={y - GAP} to={y} />
            <Box x={x} y={y} w={width} h={height} r={radius} style={S.sheetDashed} />
            {/* An hour with nothing after it. */}
            <Bar x={x + ROW.inset + 3} y={y + 19} w={21} soft />
          </g>
        );
      })}
    </g>
  );
};

/** The month: a card, its title, the weekdays and five weeks, one day chosen. */
const Calendar = () => {
  const card = { x: ROW.x, y: TOP, w: ROW.width, h: 180, r: 15 };
  const cell = 21;
  const gap = 3;
  // Centred, on a whole pixel (the half left over goes to the right).
  const gridX = card.x + Math.floor((card.w - (cell * 7 + gap * 6)) / 2);
  const gridY = card.y + 51;
  const chosen = { week: 1, day: 3 };
  return (
    <g>
      <Box x={card.x} y={card.y} w={card.w} h={card.h} r={card.r} style={S.sheet} />
      <Bar x={gridX + 1} y={card.y + 15} w={54} />
      <rect
        x={card.x + card.w - 35}
        y={card.y + 15}
        width={6}
        height={6}
        rx={1.5}
        style={S.barSoft}
      />
      <rect
        x={card.x + card.w - 23}
        y={card.y + 15}
        width={6}
        height={6}
        rx={1.5}
        style={S.barSoft}
      />
      {Array.from({ length: 7 }, (_, day) => (
        <rect
          key={day}
          x={gridX + day * (cell + gap) + 6}
          y={card.y + 36}
          width={9}
          height={4}
          rx={2}
          style={S.barSoft}
        />
      ))}
      {Array.from({ length: 5 }, (_, week) =>
        Array.from({ length: 7 }, (_, day) => {
          const x = gridX + day * (cell + gap);
          const y = gridY + week * (cell + gap);
          const isChosen = week === chosen.week && day === chosen.day;
          // A cell this small keeps the minimum radius.
          return isChosen ? (
            <Box key={`${week}-${day}`} x={x} y={y} w={cell} h={cell} r={3} style={S.cellChosen} />
          ) : (
            <rect
              key={`${week}-${day}`}
              x={x}
              y={y}
              width={cell}
              height={cell}
              rx={3}
              style={S.cell}
              opacity={1 - week * 0.16}
            />
          );
        }),
      )}
    </g>
  );
};

/**
 * A conversation: the customer's question on the left (put forward, an
 * avatar at its start), the answer on the right, and a reply still being
 * typed, dashed, its three dots waiting. Each bubble spans the row less 40,
 * one side each, so the talk zigzags down the grid.
 */
const Conversation = () => {
  const { x, width, height, radius, inset } = ROW;
  const bubble = 140;
  const step = height + GAP;
  const avatar = height - inset * 2;
  const right = x + width - bubble;
  return (
    <g>
      {/* The question, put forward. */}
      <rect
        x={x - 3}
        y={TOP - 3}
        width={bubble + 6}
        height={height + 6}
        rx={radius + 3}
        style={S.halo}
      />
      <Box x={x} y={TOP} w={bubble} h={height} r={radius} style={S.sheetChosen} />
      <rect
        x={x + inset}
        y={TOP + inset}
        width={avatar}
        height={avatar}
        rx={avatar / 2}
        style={S.slotChosen}
      />
      <Bar x={x + inset + avatar + 12} y={TOP + 13} w={70} />
      <Bar x={x + inset + avatar + 12} y={TOP + 25} w={45} soft />
      {/* The answer, on the other side. */}
      <g opacity={FADE[1]}>
        <Box x={right} y={TOP + step} w={bubble} h={height} r={radius} style={S.sheet} />
        <Bar x={right + bubble - inset - 3 - 80} y={TOP + step + 13} w={80} />
        <Bar x={right + bubble - inset - 3 - 55} y={TOP + step + 25} w={55} soft />
      </g>
      {/* A reply on its way: dashed, three dots. */}
      <g opacity={FADE[2]}>
        <Box x={x} y={TOP + step * 2} w={bubble} h={height} r={radius} style={S.sheetDashed} />
        {[0, 1, 2].map((dot) => (
          <circle
            key={dot}
            cx={x + inset + 6 + dot * 10}
            cy={TOP + step * 2 + height / 2}
            r={2.5}
            style={S.bar}
          />
        ))}
      </g>
    </g>
  );
};

/**
 * A figure and its curve, on a card the height of the month: the label and
 * the figure on top, the curve over a dashed baseline, its peak put forward
 * (a dot in ink on its halo), what is under it lightly washed.
 */
const Chart = () => {
  const card = { x: ROW.x, y: TOP, w: ROW.width, h: 180, r: 15 };
  const left = card.x + 15;
  const right = card.x + card.w - 15;
  const base = card.y + card.h - 24.5;
  // Gentle hills, the last one the highest, every point on the 15-unit rhythm.
  const points: [number, number][] = [
    [left, base - 12],
    [left + 30, base - 30],
    [left + 60, base - 18],
    [left + 90, base - 51],
    [left + 120, base - 36],
    [right, base - 81],
  ];
  const line = points
    .map(([x, y], index) => {
      if (index === 0) return `M${x} ${y}`;
      const [px, py] = points[index - 1];
      const mid = (px + x) / 2;
      return `C${mid} ${py} ${mid} ${y} ${x} ${y}`;
    })
    .join(" ");
  const [peakX, peakY] = points[points.length - 1];
  return (
    <g>
      <Box x={card.x} y={card.y} w={card.w} h={card.h} r={card.r} style={S.sheet} />
      <Bar x={left + 1} y={card.y + 15} w={54} soft />
      <rect x={left + 1} y={card.y + 28} width={72} height={10} rx={5} style={S.mark} />
      <path d={`${line} L${right} ${base} L${left} ${base} Z`} style={{ fill: ink(5) }} />
      <line
        x1={left}
        y1={base}
        x2={right}
        y2={base}
        style={{ ...S.thread, strokeDasharray: "3 3" }}
      />
      <path d={line} style={{ stroke: INK_CHOSEN, strokeWidth: 1.5, fill: "none" }} />
      <circle cx={peakX} cy={peakY} r={6} style={S.halo} />
      <circle cx={peakX} cy={peakY} r={3} style={S.mark} />
    </g>
  );
};

/** The four-pointed spark that stands for an AI assistant. */
const Spark = ({ cx, cy, r }: { cx: number; cy: number; r: number }) => (
  <path
    d={`M${cx} ${cy - r} Q${cx} ${cy} ${cx + r} ${cy} Q${cx} ${cy} ${cx} ${cy + r} Q${cx} ${cy} ${cx - r} ${cy} Q${cx} ${cy} ${cx} ${cy - r} Z`}
    style={S.mark}
  />
);

/**
 * AI assistants: an assistant's answer put forward (its spark in the icon
 * slot), its thread down to the visit it sends to the store (a product,
 * its 4:3 photo), then the booking still to come, dashed.
 */
const Assistants = () => {
  const { x, width, height, inset } = ROW;
  const step = height + GAP;
  const threadX = x + width / 2;
  const slot = height - inset * 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      <Row y={TOP} chosen slot="icon" />
      <Spark cx={x + inset + slot / 2} cy={TOP + inset + slot / 2} r={8} />
      <g opacity={FADE[1]}>
        <Thread x={threadX} from={TOP + height} to={TOP + step} />
        <Row y={TOP + step} slot="photo" amount />
      </g>
      <g opacity={FADE[2]}>
        <Thread x={threadX} from={TOP + step + height} to={TOP + step * 2} />
        <Box x={x} y={TOP + step * 2} w={width} h={height} r={ROW.radius} style={S.sheetDashed} />
        <Bar x={x + inset + 3} y={TOP + step * 2 + 19} w={60} soft />
      </g>
      <Count cx={x + width - 3} cy={TOP + 3} />
    </g>
  );
};

/**
 * A row settled: the row's slot is a round mark with its tick, in ink for
 * the row put forward, quiet for the others. No count: nothing waits.
 */
const CheckedRow = ({ y, chosen }: { y: number; chosen?: boolean }) => {
  const { x, width, height, radius, inset } = ROW;
  const size = height - inset * 2;
  const cx = x + inset + size / 2;
  const cy = y + height / 2;
  const text = x + inset + size + 12;
  return (
    <g>
      {chosen ? (
        <rect
          x={x - 3}
          y={y - 3}
          width={width + 6}
          height={height + 6}
          rx={radius + 3}
          style={S.halo}
        />
      ) : null}
      <Box x={x} y={y} w={width} h={height} r={radius} style={chosen ? S.sheetChosen : S.sheet} />
      <circle cx={cx} cy={cy} r={size / 2} style={chosen ? S.mark : S.slot} />
      <path
        d={`M${cx - 5} ${cy + 0.5} l3.5 3.5 l6.5 -7`}
        style={{
          stroke: chosen ? "var(--card)" : ink(30),
          strokeWidth: 1.75,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          fill: "none",
        }}
      />
      <Bar x={text} y={y + 13} w={70} />
      <Bar x={text} y={y + 25} w={45} soft />
    </g>
  );
};

/** Three settled rows stacked on a thread: everything checked. */
const Checks = () => {
  const step = ROW.height + GAP;
  const threadX = ROW.x + ROW.width / 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      {FADE.map((opacity, index) => {
        const y = TOP + index * step;
        return (
          <g key={y} opacity={opacity}>
            {index > 0 ? <Thread x={threadX} from={y - GAP} to={y} /> : null}
            <CheckedRow y={y} chosen={index === 0} />
          </g>
        );
      })}
    </g>
  );
};

/**
 * An invoice as a row: the document in the slot (a page, its corner folded,
 * two lines of text), the supplier and its number, the amount at the end.
 */
const InvoiceRow = ({ y, chosen }: { y: number; chosen?: boolean }) => {
  const { x, width, height, radius, inset } = ROW;
  const pageH = height - inset * 2;
  const pageW = 21;
  const px = x + inset + 3;
  const py = y + inset;
  const fold = 6;
  const text = px + pageW + 12;
  const edge = chosen ? S.sheetChosen : S.sheet;
  return (
    <g>
      {chosen ? (
        <rect
          x={x - 3}
          y={y - 3}
          width={width + 6}
          height={height + 6}
          rx={radius + 3}
          style={S.halo}
        />
      ) : null}
      <Box x={x} y={y} w={width} h={height} r={radius} style={edge} />
      {/* The page, its top right corner folded over. */}
      <path
        d={`M${px + 0.5} ${py + 3.5} a3 3 0 0 1 3 -3 h${pageW - fold - 4} l${fold} ${fold} v${pageH - fold - 4} a3 3 0 0 1 -3 3 h${-(pageW - 7)} a3 3 0 0 1 -3 -3 z`}
        style={edge}
      />
      <path
        d={`M${px + pageW - fold - 0.5} ${py + 0.5} v${fold - 2} a2 2 0 0 0 2 2 h${fold - 2}`}
        style={{ ...edge, fill: "none" }}
      />
      <rect
        x={px + 5}
        y={py + 12}
        width={pageW - 10}
        height={2}
        rx={1}
        style={chosen ? S.mark : S.bar}
      />
      <rect x={px + 5} y={py + 17} width={pageW - 14} height={2} rx={1} style={S.barSoft} />
      <Bar x={text} y={y + 13} w={58} />
      <Bar x={text} y={y + 25} w={36} soft />
      <Bar x={x + width - inset - 26} y={y + 13} w={26} soft={!chosen} />
    </g>
  );
};

/** Three invoices stacked on a thread, the newest put forward: the supplier invoices' inbox. */
const Invoices = () => {
  const step = ROW.height + GAP;
  const threadX = ROW.x + ROW.width / 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      {FADE.map((opacity, index) => {
        const y = TOP + index * step;
        return (
          <g key={y} opacity={opacity}>
            {index > 0 ? <Thread x={threadX} from={y - GAP} to={y} /> : null}
            <InvoiceRow y={y} chosen={index === 0} />
          </g>
        );
      })}
    </g>
  );
};

/**
 * A reservation as the list shows it: the status tile on the left, the
 * number and its status pill over the customer, the dates (start, arrow,
 * end, the hour under each), and the amount at the end.
 */
const ReservationRow = ({ y, chosen }: { y: number; chosen?: boolean }) => {
  const { x, width, height, radius, inset } = ROW;
  const size = height - inset * 2;
  const tx = x + inset;
  const ty = y + inset;
  const text = tx + size + 9;
  const dates = x + 97;
  return (
    <g>
      {chosen ? (
        <rect
          x={x - 3}
          y={y - 3}
          width={width + 6}
          height={height + 6}
          rx={radius + 3}
          style={S.halo}
        />
      ) : null}
      <Box x={x} y={y} w={width} h={height} r={radius} style={chosen ? S.sheetChosen : S.sheet} />
      {/* The status tile, concentric with the row, its hourglass in the middle. */}
      <rect
        x={tx}
        y={ty}
        width={size}
        height={size}
        rx={Math.max(radius - inset, 3)}
        style={chosen ? S.mark : S.slot}
      />
      <path
        d={`M${tx + size / 2 - 4} ${ty + 8.5} h8 M${tx + size / 2 - 4} ${ty + size - 8.5} h8 M${tx + size / 2 - 3} ${ty + 8.5} l6 ${size - 17} M${tx + size / 2 + 3} ${ty + 8.5} l-6 ${size - 17}`}
        style={{
          stroke: chosen ? "var(--card)" : ink(30),
          strokeWidth: 1.25,
          strokeLinecap: "round",
          fill: "none",
        }}
      />
      {/* The number, its status pill and its dot; the customer under it. */}
      <Bar x={text} y={y + 13} w={20} />
      <rect x={text + 24} y={y + 12} width={18} height={8} rx={4} style={S.slot} />
      <circle cx={text + 28} cy={y + 16} r={1.5} style={chosen ? S.mark : S.bar} />
      <Bar x={text} y={y + 25} w={36} soft />
      {/* The dates: start, arrow, end, the hours under them. */}
      <Bar x={dates} y={y + 13} w={14} />
      <path
        d={`M${dates + 18} ${y + 16} h6 m-2 -2 l2 2 l-2 2`}
        style={{ stroke: ink(30), strokeWidth: 1, strokeLinecap: "round", fill: "none" }}
      />
      <Bar x={dates + 28} y={y + 13} w={14} />
      <Bar x={dates} y={y + 25} w={10} soft />
      <Bar x={dates + 28} y={y + 25} w={10} soft />
      {/* The amount. */}
      <Bar x={x + width - inset - 16} y={y + 13} w={16} soft={!chosen} />
    </g>
  );
};

/** Three reservations stacked on a thread, the next one put forward. */
const Reservations = () => {
  const step = ROW.height + GAP;
  const threadX = ROW.x + ROW.width / 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      {FADE.map((opacity, index) => {
        const y = TOP + index * step;
        return (
          <g key={y} opacity={opacity}>
            {index > 0 ? <Thread x={threadX} from={y - GAP} to={y} /> : null}
            <ReservationRow y={y} chosen={index === 0} />
          </g>
        );
      })}
    </g>
  );
};

/**
 * A list that could not load: the rows only dashed outlines, nothing in
 * them, and the first one carrying the mark, an exclamation in ink.
 */
const LoadError = () => {
  const { x, width, height, radius, inset } = ROW;
  const step = height + GAP;
  const threadX = x + width / 2;
  const size = height - inset * 2;
  const cx = x + inset + size / 2;
  const cy = TOP + height / 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      {FADE.map((opacity, index) => {
        const y = TOP + index * step;
        return (
          <g key={y} opacity={opacity}>
            {index > 0 ? <Thread x={threadX} from={y - GAP} to={y} /> : null}
            <Box x={x} y={y} w={width} h={height} r={radius} style={S.sheetDashed} />
            {index > 0 ? (
              <>
                <Bar x={x + inset + size + 12} y={y + 13} w={60} soft />
                <Bar x={x + inset + size + 12} y={y + 25} w={36} soft />
              </>
            ) : null}
          </g>
        );
      })}
      {/* The mark, and where the row's words would be. */}
      <circle cx={cx} cy={cy} r={size / 2} style={S.mark} />
      <path
        d={`M${cx} ${cy - 6} v6.5`}
        style={{ stroke: "var(--card)", strokeWidth: 2, strokeLinecap: "round" }}
      />
      <circle cx={cx} cy={cy + 5.5} r={1.25} style={{ fill: "var(--card)" }} />
      <Bar x={x + inset + size + 12} y={TOP + 13} w={60} />
      <Bar x={x + inset + size + 12} y={TOP + 25} w={36} soft />
    </g>
  );
};

/**
 * The store's link as a piece: a globe in its slot, the address, and the ink
 * copy pill at its end, put forward.
 */
const LinkRow = ({ y }: { y: number }) => {
  const { x, width, height, radius, inset } = ROW;
  const slot = height - inset * 2;
  const text = x + inset + slot + 12;
  const pillW = 40;
  const cx = x + inset + slot / 2;
  const cy = y + height / 2;
  return (
    <g>
      <rect
        x={x - 3}
        y={y - 3}
        width={width + 6}
        height={height + 6}
        rx={radius + 3}
        style={S.halo}
      />
      <Box x={x} y={y} w={width} h={height} r={radius} style={S.sheetChosen} />
      <rect
        x={x + inset}
        y={y + inset}
        width={slot}
        height={slot}
        rx={Math.max(radius - inset, 3)}
        style={S.slotChosen}
      />
      {/* The globe: its rim, its equator and its meridian. */}
      <g style={{ stroke: INK_CHOSEN, strokeWidth: 1, fill: "none" }}>
        <circle cx={cx} cy={cy} r={7.5} />
        <path d={`M${cx - 7.5} ${cy} h15 M${cx} ${cy - 7.5} c4 4 4 11 0 15 c-4 -4 -4 -11 0 -15`} />
      </g>
      <Bar x={text} y={y + height / 2 - 3} w={64} />
      {/* The copy pill, in ink. */}
      <rect
        x={x + width - inset - pillW}
        y={y + inset + 4}
        width={pillW}
        height={slot - 8}
        rx={(slot - 8) / 2}
        style={S.mark}
      />
    </g>
  );
};

/**
 * Sharing the store: its link put forward, the first request it brings on the
 * thread under it, capped by the Outremer "1", and the next one still to come,
 * dashed.
 */
const Share = () => {
  const step = ROW.height + GAP;
  const threadX = ROW.x + ROW.width / 2;
  const second = TOP + step;
  const third = TOP + step * 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      <LinkRow y={TOP} />
      <Thread x={threadX} from={TOP + ROW.height} to={second} />
      <Row y={second} slot="avatar" amount />
      <g opacity={FADE[2]}>
        <Thread x={threadX} from={second + ROW.height} to={third} />
        <Box
          x={ROW.x}
          y={third}
          w={ROW.width}
          h={ROW.height}
          r={ROW.radius}
          style={S.sheetDashed}
        />
      </g>
      <Count cx={ROW.x + ROW.width - 3} cy={second + 3} />
    </g>
  );
};

/** The halo and the edge of a piece put forward, or the plain edge. */
const Piece = ({ y, chosen, dashed }: { y: number; chosen?: boolean; dashed?: boolean }) => {
  const { x, width, height, radius } = ROW;
  return (
    <g>
      {chosen ? (
        <rect
          x={x - 3}
          y={y - 3}
          width={width + 6}
          height={height + 6}
          rx={radius + 3}
          style={S.halo}
        />
      ) : null}
      <Box
        x={x}
        y={y}
        w={width}
        h={height}
        r={radius}
        style={dashed ? S.sheetDashed : chosen ? S.sheetChosen : S.sheet}
      />
    </g>
  );
};

/**
 * The first product: put forward, its 4:3 photo (a hill and a sun in it), its
 * name and its price in ink; the next ones still to come, dashed, each with
 * its "+" waiting.
 */
const Product = () => {
  const { x, width, height, radius, inset } = ROW;
  const step = height + GAP;
  const threadX = x + width / 2;
  const slotH = height - inset * 2;
  const slotW = (slotH * 4) / 3;
  const px = x + inset;
  const py = TOP + inset;
  const text = px + slotW + 12;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      <Piece y={TOP} chosen />
      <rect
        x={px}
        y={py}
        width={slotW}
        height={slotH}
        rx={Math.max(radius - inset, 3)}
        style={S.slotChosen}
      />
      <path
        d={`M${px + 3} ${py + slotH - 4} l9 -10 l6 6 l4 -4 l11 8`}
        style={{ stroke: INK_CHOSEN, strokeWidth: 1, strokeLinejoin: "round", fill: "none" }}
      />
      <circle cx={px + slotW - 9} cy={py + 8} r={3} style={S.mark} />
      <Bar x={text} y={TOP + 13} w={62} />
      <rect x={text} y={TOP + 25} width={26} height={6} rx={3} style={S.mark} />
      {[1, 2].map((index) => {
        const y = TOP + index * step;
        const cx = x + inset + slotW / 2;
        const cy = y + height / 2;
        return (
          <g key={y} opacity={FADE[index]}>
            <Thread x={threadX} from={y - GAP} to={y} />
            <Piece y={y} dashed />
            <path
              d={`M${cx - 5} ${cy} h10 M${cx} ${cy - 5} v10`}
              style={{ stroke: ink(30), strokeWidth: 1.25, strokeLinecap: "round" }}
            />
          </g>
        );
      })}
    </g>
  );
};

/**
 * Online payment: a card payment put forward, the card in its slot (its
 * stripe and its chip) and the amount in ink with its tick; the deposit under
 * it, then a payout to come, dashed.
 */
const Payment = () => {
  const { x, width, height, radius, inset } = ROW;
  const step = height + GAP;
  const threadX = x + width / 2;
  const slotH = height - inset * 2;
  const slotW = (slotH * 4) / 3;
  const card = (y: number, chosen: boolean) => {
    const cx = x + inset;
    const cy = y + inset;
    return (
      <g>
        <rect
          x={cx + 0.5}
          y={cy + 0.5}
          width={slotW - 1}
          height={slotH - 1}
          rx={Math.max(radius - inset, 3)}
          style={chosen ? S.cellChosen : { fill: ink(4), stroke: ink(13), strokeWidth: 1 }}
        />
        <rect x={cx} y={cy + 7} width={slotW} height={4} style={chosen ? S.mark : S.bar} />
        <rect x={cx + 5} y={cy + 16} width={7} height={5} rx={1.5} style={S.bar} />
      </g>
    );
  };
  const text = x + inset + slotW + 12;
  const amountX = x + width - inset - 26;
  const second = TOP + step;
  const third = TOP + step * 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      <Piece y={TOP} chosen />
      {card(TOP, true)}
      <Bar x={text} y={TOP + 13} w={48} />
      <Bar x={text} y={TOP + 25} w={32} soft />
      <rect x={amountX} y={TOP + 13} width={26} height={6} rx={3} style={S.mark} />
      <path
        d={`M${amountX + 9} ${TOP + 28} l3 3 l6 -6`}
        style={{ stroke: INK_CHOSEN, strokeWidth: 1.25, strokeLinecap: "round", fill: "none" }}
      />
      <g opacity={FADE[1]}>
        <Thread x={threadX} from={TOP + height} to={second} />
        <Piece y={second} />
        {card(second, false)}
        <Bar x={text} y={second + 13} w={56} />
        <Bar x={text} y={second + 25} w={36} soft />
        <Bar x={amountX} y={second + 13} w={26} soft />
      </g>
      <g opacity={FADE[2]}>
        <Thread x={threadX} from={second + height} to={third} />
        <Piece y={third} dashed />
      </g>
    </g>
  );
};

/** The plus waiting in a dashed piece's slot. */
const Plus = ({ cx, cy }: { cx: number; cy: number }) => (
  <path
    d={`M${cx - 5} ${cy} h10 M${cx} ${cy - 5} v10`}
    style={{ stroke: ink(30), strokeWidth: 1.25, strokeLinecap: "round" }}
  />
);

/**
 * A customer as the list shows them: the round avatar (a head and shoulders
 * in it), the name over the contact line with its envelope, and the count of
 * their rentals in a pill at the end.
 */
const CustomerRow = ({ y, chosen }: { y: number; chosen?: boolean }) => {
  const { x, width, height, inset } = ROW;
  const size = height - inset * 2;
  const cx = x + inset + size / 2;
  const cy = y + height / 2;
  const text = x + inset + size + 12;
  const glyph = chosen ? "var(--card)" : ink(22);
  return (
    <g>
      <Piece y={y} chosen={chosen} />
      <circle cx={cx} cy={cy} r={size / 2} style={chosen ? S.mark : S.slot} />
      <circle cx={cx} cy={cy - 3} r={4} style={{ fill: glyph }} />
      <path d={`M${cx - 7.5} ${cy + 9} a7.5 6.5 0 0 1 15 0 z`} style={{ fill: glyph }} />
      <Bar x={text} y={y + 13} w={58} />
      {/* The envelope, then the address. */}
      <rect
        x={text + 0.5}
        y={y + 24.5}
        width={9}
        height={7}
        rx={1.5}
        style={{ stroke: ink(30), strokeWidth: 1, fill: "none" }}
      />
      <path
        d={`M${text + 1} ${y + 25.5} l4 3 l4 -3`}
        style={{ stroke: ink(30), strokeWidth: 1, fill: "none", strokeLinejoin: "round" }}
      />
      <Bar x={text + 13} y={y + 25} w={38} soft />
      {/* Their rentals, counted in a pill. */}
      <rect
        x={x + width - inset - 24}
        y={y + 14}
        width={24}
        height={17}
        rx={8.5}
        style={chosen ? S.slotChosen : S.slot}
      />
      <Bar x={x + width - inset - 16} y={y + 19.5} w={8} soft={!chosen} />
    </g>
  );
};

/** Three customers on a thread, the first put forward. */
const Customers = () => {
  const step = ROW.height + GAP;
  const threadX = ROW.x + ROW.width / 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      {FADE.map((opacity, index) => {
        const y = TOP + index * step;
        return (
          <g key={y} opacity={opacity}>
            {index > 0 ? <Thread x={threadX} from={y - GAP} to={y} /> : null}
            <CustomerRow y={y} chosen={index === 0} />
          </g>
        );
      })}
    </g>
  );
};

/**
 * The units of a product, one by one: the first put forward, its tag in ink,
 * its identifier and its status pill with the dot; the second plain; the
 * third still to come, dashed, its "+" waiting.
 */
const Units = () => {
  const { x, width, height, radius, inset } = ROW;
  const step = height + GAP;
  const threadX = x + width / 2;
  const size = height - inset * 2;
  const unit = (y: number, chosen: boolean) => {
    const tx = x + inset;
    const ty = y + inset;
    const text = tx + size + 12;
    return (
      <g>
        <rect
          x={tx}
          y={ty}
          width={size}
          height={size}
          rx={Math.max(radius - inset, 3)}
          style={chosen ? S.slotChosen : S.slot}
        />
        {/* The tag: its body, the hole for its string. */}
        <path
          d={`M${tx + 7.5} ${ty + 9.5} h8 l5 4 l-5 4 h-8 z`}
          style={{
            stroke: chosen ? INK_CHOSEN : ink(30),
            strokeWidth: 1,
            strokeLinejoin: "round",
            fill: "none",
          }}
        />
        <circle cx={tx + 15} cy={ty + 13.5} r={1.25} style={chosen ? S.mark : S.bar} />
        <Bar x={text} y={y + 13} w={34} />
        <Bar x={text} y={y + 25} w={52} soft />
        {/* The status pill and its dot. */}
        <rect
          x={x + width - inset - 34}
          y={y + 14}
          width={34}
          height={17}
          rx={8.5}
          style={chosen ? S.slotChosen : S.slot}
        />
        <circle cx={x + width - inset - 26} cy={y + 22.5} r={2.5} style={chosen ? S.mark : S.bar} />
        <Bar x={x + width - inset - 20} y={y + 19.5} w={13} soft={!chosen} />
      </g>
    );
  };
  const second = TOP + step;
  const third = TOP + step * 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      <Piece y={TOP} chosen />
      {unit(TOP, true)}
      <g opacity={FADE[1]}>
        <Thread x={threadX} from={TOP + height} to={second} />
        <Piece y={second} />
        {unit(second, false)}
      </g>
      <g opacity={FADE[2]}>
        <Thread x={threadX} from={second + height} to={third} />
        <Piece y={third} dashed />
        <Plus cx={x + inset + size / 2} cy={third + height / 2} />
      </g>
    </g>
  );
};

/**
 * The planning of a product: one lane per unit, its tag on the left and its
 * bookings as bars along the days; the first lane put forward, its booking in
 * ink; the last lane still to come, dashed.
 */
const Planning = () => {
  const { x, width, height, radius, inset } = ROW;
  const step = height + GAP;
  const threadX = x + width / 2;
  const size = height - inset * 2;
  const track = x + inset + size + 9;
  const end = x + width - inset;
  const lane = (y: number, chosen: boolean, bars: [number, number][]) => (
    <g>
      <rect
        x={x + inset}
        y={y + inset}
        width={size}
        height={size}
        rx={Math.max(radius - inset, 3)}
        style={chosen ? S.slotChosen : S.slot}
      />
      <Bar x={x + inset + 6} y={y + height / 2 - 3} w={size - 12} soft={!chosen} />
      {/* The days, a tick each 12px, under the bookings. */}
      <path
        d={Array.from({ length: Math.floor((end - track) / 12) + 1 }, (_, i) => {
          const tx = track + i * 12 + 0.5;
          return `M${tx} ${y + inset + 2} v${size - 4}`;
        }).join(" ")}
        style={{ stroke: ink(6), strokeWidth: 1 }}
      />
      {bars.map(([from, span], i) => (
        <rect
          key={from}
          x={track + from * 12 + 1}
          y={y + height / 2 - 6}
          width={span * 12 - 2}
          height={12}
          rx={6}
          style={chosen && i === 0 ? S.mark : chosen ? S.slotChosen : S.slot}
        />
      ))}
    </g>
  );
  const second = TOP + step;
  const third = TOP + step * 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      <Piece y={TOP} chosen />
      {lane(TOP, true, [
        [1, 4],
        [7, 3],
      ])}
      <g opacity={FADE[1]}>
        <Thread x={threadX} from={TOP + height} to={second} />
        <Piece y={second} />
        {lane(second, false, [[3, 5]])}
      </g>
      <g opacity={FADE[2]}>
        <Thread x={threadX} from={second + height} to={third} />
        <Piece y={third} dashed />
        <Plus cx={x + inset + size / 2} cy={third + height / 2} />
      </g>
    </g>
  );
};

/**
 * A unit's history: each event a row, its round mark (the arrow out for a
 * rental, back in for a return, the spanner for a repair), what happened and
 * when, the latest put forward.
 */
const Activity = () => {
  const { x, width, height, inset } = ROW;
  const step = height + GAP;
  const threadX = x + width / 2;
  const size = height - inset * 2;
  const glyphs = [
    // Out, to the customer.
    (cx: number, cy: number) => `M${cx - 4} ${cy + 4} l8 -8 m-6 0 h6 v6`,
    // Back in.
    (cx: number, cy: number) => `M${cx + 4} ${cy - 4} l-8 8 m0 -6 v6 h6`,
    // A check: a tick.
    (cx: number, cy: number) => `M${cx - 4.5} ${cy} l3 3 l6 -6`,
  ];
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      {FADE.map((opacity, index) => {
        const y = TOP + index * step;
        const chosen = index === 0;
        const cx = x + inset + size / 2;
        const cy = y + height / 2;
        const text = x + inset + size + 12;
        return (
          <g key={y} opacity={opacity}>
            {index > 0 ? <Thread x={threadX} from={y - GAP} to={y} /> : null}
            <Piece y={y} chosen={chosen} />
            <circle cx={cx} cy={cy} r={size / 2} style={chosen ? S.mark : S.slot} />
            <path
              d={glyphs[index]!(cx, cy)}
              style={{
                stroke: chosen ? "var(--card)" : ink(30),
                strokeWidth: 1.25,
                strokeLinecap: "round",
                strokeLinejoin: "round",
                fill: "none",
              }}
            />
            <Bar x={text} y={y + 13} w={[64, 52, 58][index]!} />
            <Bar x={text} y={y + 25} w={30} soft />
            <Bar x={x + width - inset - 22} y={y + 13} w={22} soft />
          </g>
        );
      })}
    </g>
  );
};

/**
 * Accessories: the product put forward (its 4:3 photo, its name, its price in
 * ink), the thread forking under it to two smaller pieces still to come,
 * dashed, each with its "+" waiting, and the cart where they meet, faded.
 */
const Accessories = () => {
  const { x, width, height, radius, inset } = ROW;
  const step = height + GAP;
  const slotH = height - inset * 2;
  const slotW = (slotH * 4) / 3;
  const px = x + inset;
  const py = TOP + inset;
  const text = px + slotW + 12;
  const second = TOP + step;
  const half = (width - GAP) / 2;
  const left = x;
  const right = x + half + GAP;
  const mid = x + width / 2 + 0.5;
  const fork = TOP + height + GAP / 2 + 0.5;
  const leftMid = left + half / 2 + 0.5;
  const rightMid = right + half / 2 + 0.5;
  const third = TOP + step * 2;
  return (
    <g>
      <Ground y={TOP} rows={FADE.length} />
      <Piece y={TOP} chosen />
      <rect
        x={px}
        y={py}
        width={slotW}
        height={slotH}
        rx={Math.max(radius - inset, 3)}
        style={S.slotChosen}
      />
      <path
        d={`M${px + 3} ${py + slotH - 4} l9 -10 l6 6 l4 -4 l11 8`}
        style={{ stroke: INK_CHOSEN, strokeWidth: 1, strokeLinejoin: "round", fill: "none" }}
      />
      <circle cx={px + slotW - 9} cy={py + 8} r={3} style={S.mark} />
      <Bar x={text} y={TOP + 13} w={62} />
      <rect x={text} y={TOP + 25} width={26} height={6} rx={3} style={S.mark} />
      <g opacity={FADE[1]}>
        {/* The fork: down from the product, out to each accessory. */}
        <path
          d={`M${mid} ${TOP + height} V${fork} M${leftMid} ${second} V${fork} H${rightMid} V${second}`}
          style={{ ...S.thread, fill: "none" }}
        />
        {[left, right].map((ax) => (
          <g key={ax}>
            <Box x={ax} y={second} w={half} h={height} r={radius} style={S.sheetDashed} />
            <Plus cx={ax + inset + slotH / 2} cy={second + height / 2} />
            <Bar
              x={ax + inset + slotH + 9}
              y={second + height / 2 - 3}
              w={half - slotH - inset * 2 - 9}
              soft
            />
          </g>
        ))}
      </g>
      <g opacity={FADE[2]}>
        <path
          d={`M${leftMid} ${second + height} V${third - GAP / 2 + 0.5} H${rightMid} V${second + height} M${mid} ${third - GAP / 2 + 0.5} V${third}`}
          style={{ ...S.thread, fill: "none" }}
        />
        <Piece y={third} />
        {/* The cart: its basket and its wheels, then the line it adds. */}
        <path
          d={`M${px + 4} ${third + 12} h4 l3 12 h13 l3 -9 h-17`}
          style={{
            stroke: ink(30),
            strokeWidth: 1.25,
            strokeLinejoin: "round",
            strokeLinecap: "round",
            fill: "none",
          }}
        />
        <circle cx={px + 13} cy={third + 29} r={1.5} style={S.bar} />
        <circle cx={px + 22} cy={third + 29} r={1.5} style={S.bar} />
        <Bar x={text} y={third + 13} w={70} />
        <Bar x={text} y={third + 25} w={44} soft />
      </g>
    </g>
  );
};

const DRAWINGS: Record<EmptyIllustrationVariant, () => ReactNode> = {
  requests: () => <Stack slot="photo" amount />,
  day: () => <Day />,
  calendar: () => <Calendar />,
  list: () => <Stack slot="icon" />,
  customers: () => <Customers />,
  promoCodes: () => <Coupons />,
  referrals: () => <Referrals />,
  conversations: () => <Conversation />,
  partners: () => <Partners />,
  chart: () => <Chart />,
  assistants: () => <Assistants />,
  checks: () => <Checks />,
  invoices: () => <Invoices />,
  reservations: () => <Reservations />,
  loadError: () => <LoadError />,
  share: () => <Share />,
  product: () => <Product />,
  payment: () => <Payment />,
  units: () => <Units />,
  planning: () => <Planning />,
  activity: () => <Activity />,
  accessories: () => <Accessories />,
};

interface EmptyIllustrationProps {
  /** Which piece of the app it draws: request rows, the day, the month, any list, customers, promo codes, a conversation, partners, a chart, AI assistants, items all checked, invoices, reservations, a list that failed to load, the store's link, a product, a payment, a product's units, their planning, their activity, accessories. */
  variant: EmptyIllustrationVariant;
  className?: string;
}

function EmptyIllustration({ variant, className }: EmptyIllustrationProps) {
  return (
    <div
      aria-hidden
      data-slot="empty-illustration"
      data-variant={variant}
      className={cn("relative shrink-0", className)}
      // Full size wherever it fits; on a phone's narrower card it shrinks
      // with it, its 1px strokes kept at 1px (`non-scaling-stroke`).
      style={{ width: WIDTH, maxWidth: "100%", aspectRatio: `${WIDTH} / ${HEIGHT}` }}
    >
      {/* The grid, on the drawing's own edges (`GRID`), fading out from the
          middle; the stack's ground hides it under the pieces. */}
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        fill="none"
        className="absolute inset-0 [&_*]:[vector-effect:non-scaling-stroke]"
        style={{
          maskImage: "radial-gradient(closest-side at 50% 50%, black 40%, transparent 100%)",
          WebkitMaskImage: "radial-gradient(closest-side at 50% 50%, black 40%, transparent 100%)",
        }}
      >
        <g style={{ stroke: ink(8), strokeWidth: 1 }}>
          {GRID.columns.map((x) => (
            <line key={`c${x}`} x1={x} y1={0} x2={x} y2={HEIGHT} />
          ))}
          {GRID.lines.map((y) => (
            <line key={`l${y}`} x1={0} y1={y} x2={WIDTH} y2={y} />
          ))}
        </g>
      </svg>
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        fill="none"
        className="relative block overflow-visible [&_*]:[vector-effect:non-scaling-stroke]"
      >
        {DRAWINGS[variant]()}
      </svg>
    </div>
  );
}

export { EmptyIllustration };
