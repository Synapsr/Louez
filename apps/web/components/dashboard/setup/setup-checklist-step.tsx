"use client";

import Link from "next/link";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ChevronDown, ExternalLink } from "lucide-react";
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
  storeUrl: string;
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
  storeUrl,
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
          "group/trigger flex w-full items-center gap-l",
          "corner-m px-l py-l",
          "text-left",
          isExpandable && "hover:bg-muted/50 transition-colors duration-150",
        )}
      >
        <SetupStepIndicator completed={item.completed} isCurrent={isCurrent} />
        <span
          className={cn(
            "flex-1 text-body-m",
            item.completed &&
              "text-muted-foreground decoration-muted-foreground/40 line-through",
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
            <div className="px-l pb-xl pl-[calc(var(--space-xxl)*1.75)]">
              <p className="text-muted-foreground text-body-s">
                {t(`setup.descriptions.${item.description}`)}
              </p>
              {(item.href || item.showStoreLink) && (
                <div className="mt-l flex flex-col items-start gap-xs">
                  {isFirstReservation && hasActiveProduct ? (
                    <StartTestReservationButton size="sm" className="h-7.5 text-body-s" />
                  ) : (
                    item.href && (
                      <Button className="h-7.5 text-body-s" render={<Link href={item.href} />}>
                        {t(item.action || "setup.start")}
                        <ArrowRight />
                      </Button>
                    )
                  )}
                  {isFirstReservation && isOnline && hasActiveProduct && (
                    <Button
                      variant="outline"
                      className="h-7.5 text-body-s"
                      render={<Link href="/dashboard/visibility" />}
                    >
                      {tVisibility("homeCard.title")}
                      <ArrowRight />
                    </Button>
                  )}
                  {item.showStoreLink && (
                    <Button
                      variant="ghost"
                      className="text-muted-foreground h-7.5 text-body-s"
                      render={<a href={storeUrl} target="_blank" rel="noreferrer" />}
                    >
                      {t("setup.viewStore")}
                      <ExternalLink />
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
