"use client";

import { useId } from "react";

import { motion, useReducedMotion } from "framer-motion";
import {
  BarChart3,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Package,
  Users,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { FeatureLockedCard } from "@/app/(dashboard)/dashboard/ai-assistant/feature-locked-card";
import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";

import { ChatDiscoveryCard } from "./chat-discovery-card";
import { ChatOrb } from "./chat-orb";
import { ChatSuggestionChip } from "./chat-suggestion-chip";

/** Whether a customer-facing surface should be advertised, and behind which CTA. */
export type ChatDiscovery = "hidden" | "activate" | "upgrade";

interface ChatEmptyStateProps {
  onPrompt: (text: string) => void;
  /**
   * The store's plan has no assistant (`chatAccessOf`): the welcome says so
   * before any question, and the suggestions become examples.
   */
  locked?: boolean;
  /**
   * A single narrow column (the side panel): the lock without its card, and
   * the suggestions as one grouped list rather than a grid of tiles.
   */
  narrow?: boolean;
  /** Defaults to hidden so the modal can reuse this without the page's plan lookups. */
  advisorDiscovery?: ChatDiscovery;
  voiceDiscovery?: ChatDiscovery;
}

/** Every chip is phrased against a real tool (calendar_upcoming, get_revenue_report, …). */
const SUGGESTIONS = [
  { key: "reservations", icon: CalendarDays },
  { key: "stats", icon: BarChart3 },
  { key: "products", icon: Package },
  { key: "customers", icon: Users },
  { key: "overdue", icon: CalendarClock },
  { key: "pending", icon: ClipboardList },
] as const;

// One orchestrated page-load moment: each chunk fades up with a light blur,
// mirroring the entrance the assistant pages already use.
const containerVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: 10, filter: "blur(4px)" },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.35, ease: [0.2, 0, 0, 1] as const },
  },
};

/**
 * The chat's welcome, shared by the full page and the modal: a greeting, the
 * most frequent actions as one-click chips, and — only while a customer-facing
 * surface is still disabled — a quiet footer pointing at it. Deliberately not
 * a marketing hero: the chips ARE the content. On a plan without the
 * assistant, the greeting gives way to the "feature locked" card and the
 * chips stay, greyed, as examples of what it would answer.
 */
export const ChatEmptyState = ({
  onPrompt,
  locked = false,
  narrow = false,
  advisorDiscovery = "hidden",
  voiceDiscovery = "hidden",
}: ChatEmptyStateProps) => {
  const t = useTranslations("dashboard.aiChat");
  const tHero = useTranslations("dashboard.aiAssistant.hero");
  const reducedMotion = useReducedMotion();
  const examplesId = useId();

  const showDiscovery = advisorDiscovery !== "hidden" || voiceDiscovery !== "hidden";

  return (
    <motion.div
      className={cn(
        "mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 py-4",
        !narrow && "sm:gap-8",
      )}
      initial={reducedMotion ? false : "hidden"}
      animate="visible"
      variants={containerVariants}
    >
      {locked ? (
        <motion.div variants={itemVariants}>
          <FeatureLockedCard variant="assistant" layout={narrow ? "stacked" : "row"} />
        </motion.div>
      ) : (
        <motion.div
          variants={itemVariants}
          className="flex flex-col items-center gap-3 text-center"
        >
          {/* The chat's orb, centred until the first question carries it to the answer. */}
          <ChatOrb>
            <AiMascot state="idle" size={48} />
          </ChatOrb>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold tracking-tight text-balance sm:text-xl">
              {t("emptyState")}
            </h2>
            <p className="text-muted-foreground text-sm text-balance">{t("emptyStateHint")}</p>
          </div>
        </motion.div>
      )}

      <motion.div variants={itemVariants} className="space-y-2">
        {locked && (
          <p id={examplesId} className="text-muted-foreground px-1 text-xs font-medium">
            {t("examples")}
          </p>
        )}
        <div
          className={cn(
            narrow ? "divide-y overflow-hidden rounded-xl border" : "grid gap-2 sm:grid-cols-2",
            narrow && locked && "bg-muted/30",
          )}
          role={locked ? "group" : undefined}
          aria-labelledby={locked ? examplesId : undefined}
        >
          {SUGGESTIONS.map(({ key, icon }) => {
            const prompt = t(`suggestions.${key}`);
            return (
              <ChatSuggestionChip
                key={key}
                icon={icon}
                label={prompt}
                onClick={locked ? undefined : () => onPrompt(prompt)}
                variant={narrow ? "row" : "card"}
              />
            );
          })}
        </div>
      </motion.div>

      {showDiscovery && (
        <motion.div variants={itemVariants} className="border-t pt-4">
          <p className="text-muted-foreground px-2 text-xs sm:px-3">{tHero("eyebrow")}</p>
          <div className="-mx-2 mt-1 space-y-0.5 sm:-mx-3">
            {advisorDiscovery !== "hidden" && (
              <ChatDiscoveryCard variant="advisor" hasAccess={advisorDiscovery === "activate"} />
            )}
            {voiceDiscovery !== "hidden" && (
              <ChatDiscoveryCard variant="voice" hasAccess={voiceDiscovery === "activate"} />
            )}
          </div>
        </motion.div>
      )}
    </motion.div>
  );
};
