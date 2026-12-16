"use client";

import Link from "next/link";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { StartTestReservationButton } from "@/components/dashboard/test-reservation/start-test-reservation-button";

import type { SetupChecklistItem } from "./use-setup-checklist-items";
import { SetupStepIndicator } from "./setup-step-indicator";

const EASE_OUT_CUBIC = [0.215, 0.61, 0.355, 1] as const;

interface SetupChecklistStepProps {
  item: SetupChecklistItem;
  isCurrent: boolean;
  isExpanded: boolean;
  /** The store has a product to book: the first reservation is rehearsed first (test-reservation). */
  hasActiveProduct: boolean;
  /** The store is online: the guide to the first customers has a live store to share. */
  isOnline: boolean;
  reducedMotion: boolean;
  onToggle: () => void;
}

/** One setup step: done, or expandable to its explanation and action. */
export const SetupChecklistStep = ({
  item,
  isCurrent,
  isExpanded,
  hasActiveProduct,
  isOnline,
  reducedMotion,
  onToggle,
}: SetupChecklistStepProps) => {
  const t = useTranslations("dashboard.home");
  const tVisibility = useTranslations("dashboard.visibility");
  const isFirstReservation = item.key === "firstReservation";
  const isExpandable = !item.completed && Boolean(item.description);

  return (
    <li className="relative">
      <button
        type="button"
        disabled={!isExpandable}
        aria-expanded={isExpandable ? isExpanded : undefined}
        onClick={onToggle}
        className={cn(
          "group/trigger flex w-full items-center gap-m",
          "corner-m px-m py-m",
          "text-left",
          isExpandable && "hover:bg-muted/50 transition-colors duration-150",
        )}
      >
        <SetupStepIndicator completed={item.completed} isCurrent={isCurrent} />
        <span
          className={cn(
            "flex-1 text-body-m",
            item.completed && "text-muted-foreground decoration-muted-foreground/40 line-through",
            isCurrent && "font-medium",
          )}
        >
          {t(`setup.steps.${item.key}`)}
        </span>
        {isExpandable && (
          <ChevronDown
            className={cn(
              "text-muted-foreground group-hover/trigger:text-foreground size-3.5 shrink-0 transition-transform duration-200",
              isExpanded && "text-foreground rotate-180",
            )}
          />
        )}
      </button>

      <AnimatePresence initial={false}>
        {isExpanded && item.description && (
          <motion.div
            initial={reducedMotion ? false : { height: 0 }}
            animate={{ height: "auto" }}
            exit={{ height: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.48, ease: EASE_OUT_CUBIC }}
            className="overflow-hidden"
          >
            {/* Under the step's words: the row's inset, the marker (20px) and its gap. */}
            <div className="pe-m pb-l ps-[calc(var(--space-m)*2+1.25rem)]">
              <p className="text-muted-foreground text-body-s">
                {t(`setup.descriptions.${item.description}`)}
              </p>
              {item.href && (
                // One column of buttons of one size and one width, words only:
                // the step's action in ink, the other white under it.
                <div className="mt-m flex flex-col gap-s">
                  {isFirstReservation && hasActiveProduct ? (
                    <StartTestReservationButton size="sm" className="w-full" />
                  ) : (
                    <Button size="sm" className="w-full" render={<Link href={item.href} />}>
                      {t(item.action || "setup.start")}
                    </Button>
                  )}
                  {isFirstReservation && isOnline && hasActiveProduct && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      render={<Link href="/dashboard/visibility" />}
                    >
                      {tVisibility("homeCard.title")}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
};
