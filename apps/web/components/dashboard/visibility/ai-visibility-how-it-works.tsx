"use client";

import { useTranslations } from "next-intl";

import {
  DRAWING_STYLES as S,
  DrawingBar as Bar,
  DrawingBox as Box,
  DrawingThread as Thread,
  HowItWorks,
} from "@/components/dashboard/shared/how-it-works";

/** 1. A customer asks an assistant, and it starts answering. */
const AskDrawing = () => (
  <g>
    {/* The question, the customer's bubble on the right. */}
    <rect x={51} y={9} width={98} height={34} rx={14} style={S.halo} />
    <Box x={54} y={12} w={92} h={28} r={11} style={S.sheetChosen} />
    <Bar x={64} y={19} w={60} />
    <Bar x={64} y={28} w={38} soft />
    {/* The assistant's reply on its way: three dots in a dashed bubble. */}
    <Box x={14} y={54} w={58} h={26} r={11} style={S.sheetDashed} />
    {[30, 43, 56].map((cx) => (
      <circle key={cx} cx={cx} cy={67} r={3} style={S.bar} data-loop="typing" />
    ))}
  </g>
);

/** 2. The store's facts, read off its page, each one ticked. */
const ReadDrawing = () => (
  <g>
    <Box x={14} y={22} w={52} h={52} r={11} style={S.sheetChosen} />
    <rect x={24} y={32} width={32} height={18} rx={4} style={S.slotChosen} />
    <Bar x={24} y={56} w={24} />
    <line x1={66} y1={48.5} x2={82} y2={48.5} style={S.thread} />
    <Thread x={82} from={20} to={77} />
    {[14, 33, 52, 71].map((y) => (
      <g key={y}>
        <line x1={82} y1={y + 6.5} x2={90} y2={y + 6.5} style={S.thread} />
        <rect x={90} y={y + 2} width={9} height={9} rx={4.5} style={S.mark} />
        <Bar x={104} y={y + 3.5} w={y === 33 ? 30 : 40} soft />
      </g>
    ))}
  </g>
);

/** 3. The answer names the store, with its link to book. */
const RecommendDrawing = () => (
  <g>
    <Box x={14} y={10} w={132} h={76} r={14} style={S.sheet} />
    <Bar x={26} y={22} w={80} />
    <Bar x={26} y={32} w={56} soft />
    {/* The store, cited: its card put forward inside the answer. */}
    <rect x={23} y={43} width={114} height={34} rx={11} style={S.halo} />
    <Box x={26} y={46} w={108} h={28} r={9} style={S.sheetChosen} />
    <rect x={33} y={52} width={16} height={16} rx={4} style={S.slotChosen} />
    <Bar x={55} y={53} w={40} />
    <Bar x={55} y={62} w={26} soft />
    <rect x={104} y={56} width={22} height={8} rx={4} style={S.mark} data-loop="pulse" />
  </g>
);

/**
 * Why it is worth it, in three steps (`HowItWorks`): customers ask an
 * assistant where to rent, Louez gives the assistants the store's facts, and
 * they name the store with its link.
 */
export const AiVisibilityHowItWorks = () => {
  const t = useTranslations("dashboard.visibility.ai.why");

  const steps = [
    { id: "ask", drawing: <AskDrawing />, text: t("ask") },
    { id: "read", drawing: <ReadDrawing />, text: t("read") },
    { id: "recommend", drawing: <RecommendDrawing />, text: t("recommend") },
  ];

  return <HowItWorks title={t("title")} steps={steps} />;
};
