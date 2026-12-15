"use client";

import { useTranslations } from "next-intl";

import {
  DRAWING_STYLES as S,
  DrawingBar as Bar,
  DrawingBox as Box,
  DrawingThread as Thread,
  HowItWorks,
} from "@/components/dashboard/shared/how-it-works";

/** A QR code: its frame, three corner marks in ink and a dot. */
const Qr = ({ x, y, size }: { x: number; y: number; size: number }) => (
  <g>
    <Box x={x} y={y} w={size} h={size} r={4} style={S.sheet} />
    {[
      [x + 5, y + 5],
      [x + size - 13, y + 5],
      [x + 5, y + size - 13],
    ].map(([markX, markY]) => (
      <rect
        key={`${markX}-${markY}`}
        x={markX}
        y={markY}
        width={8}
        height={8}
        rx={1.5}
        style={S.mark}
      />
    ))}
    <rect x={x + size - 12} y={y + size - 12} width={6} height={6} rx={1} style={S.bar} />
  </g>
);

/** 1. The partner, put forward, and the commission it earns. */
const AddDrawing = () => (
  <g>
    <rect x={21} y={13} width={118} height={42} rx={14} style={S.halo} />
    <Box x={24} y={16} w={112} h={36} r={11} style={S.sheetChosen} />
    <rect x={32} y={24} width={20} height={20} rx={4} style={S.slotChosen} />
    <Bar x={60} y={27} w={52} />
    <Bar x={60} y={37} w={34} soft />
    <Thread x={80} from={52} to={64} />
    {/* The commission, in its chip. */}
    <Box x={56} y={64} w={48} h={18} r={9} style={S.sheet} />
    <rect x={68} y={70} width={24} height={6} rx={3} style={S.mark} />
  </g>
);

/** 2. Its link and its QR poster, which bring the bookings. */
const ShareDrawing = () => (
  <g>
    <Qr x={20} y={22} size={40} />
    {/* The link, a dashed chip. */}
    <Box x={20} y={70} w={40} h={14} r={7} style={S.sheetDashed} />
    <Bar x={28} y={74} w={24} soft />
    <line x1={60} y1={42.5} x2={76} y2={42.5} style={S.thread} />
    <Thread x={76} from={24} to={61} />
    {[12, 49].map((y, index) => (
      <g key={y} opacity={index === 0 ? 1 : 0.64}>
        <line x1={76} y1={y + 12.5} x2={84} y2={y + 12.5} style={S.thread} />
        <Box x={84} y={y} w={60} h={26} r={9} style={S.sheet} />
        <rect x={90} y={y + 6} width={18} height={14} rx={3} style={S.slot} />
        <Bar x={113} y={y + 7} w={24} />
        <Bar x={113} y={y + 15} w={16} soft />
      </g>
    ))}
  </g>
);

/** 3. The month's statement: the bookings, and what is owed at the bottom. */
const PayDrawing = () => (
  <g>
    <Box x={30} y={10} w={100} h={78} r={12} style={S.sheet} />
    <Bar x={40} y={20} w={36} />
    {[34, 46].map((y) => (
      <g key={y}>
        <Bar x={40} y={y} w={44} soft />
        <Bar x={104} y={y} w={16} soft />
      </g>
    ))}
    <line x1={40} y1={60.5} x2={120} y2={60.5} style={S.thread} />
    <Bar x={40} y={70} w={28} />
    <rect x={96} y={69} width={24} height={8} rx={4} style={S.mark} />
  </g>
);

/**
 * How partners work, in three steps (`HowItWorks`): the partner and its
 * commission, its link and QR poster, the month's statement.
 */
export const PartnersHowItWorks = () => {
  const t = useTranslations("dashboard.partners");

  const steps = [
    { id: "add", drawing: <AddDrawing />, text: t("empty.steps.add") },
    { id: "share", drawing: <ShareDrawing />, text: t("empty.steps.share") },
    { id: "pay", drawing: <PayDrawing />, text: t("empty.steps.pay") },
  ];

  return <HowItWorks title={t("empty.howTitle")} steps={steps} />;
};
