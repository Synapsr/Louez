"use client";

import { useEffect, useState } from "react";

import { useReducedMotion } from "framer-motion";
import { ChevronRight, X } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@louez/ui";

import { AgentAssistantOption } from "@/components/agent-connections/agent-assistant-option";
import { AgentLogos } from "@/components/agent-connections/agent-logos";
import { Ciel } from "@/components/shared/ciel";
import type { McpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import type { OnlinePaymentsStep, SetupProgressCounts } from "@/lib/dashboard/setup-progress";
import { isSetupListShown } from "@/lib/dashboard/util.setup-list";

import { WELCOME_OVERLAY_COMPLETED_EVENT } from "../welcome-overlay";
import { type OnlinePaymentsContext, getSetupChecklistItems } from "./setup-checklist-items";
import { SetupChecklistStep } from "./setup-checklist-step";
import { SetupProgressRing } from "./setup-progress-ring";

interface SidebarSetupChecklistProps {
  counts: SetupProgressCounts;
  onlinePaymentsStep: OnlinePaymentsStep;
  onlinePaymentsContext: OnlinePaymentsContext;
  /** Where an assistant connects, while the home still offers one; null otherwise. */
  assistant: McpEndpoint | null;
  /** The storefront is public: the first-reservation step can point at it. */
  isOnline: boolean;
  /** Where the « put away » choice is kept, one per store. */
  storeId: string;
}

const dismissKey = (storeId: string) => `louez:setup-list-dismissed:${storeId}`;

/**
 * The setup list, in compact form at the foot of the sidebar: progress ring,
 * "2/6" and the next step to do. A click opens the full list beside the
 * sidebar. Shown while the store is new, as prod's home showed it
 * (isSetupListShown), never as a lasting card for a store already renting; it
 * disappears once every step is done, or when the owner puts it away (×).
 * One source: the layout's counts, test reservations left out.
 */
export const SidebarSetupChecklist = ({
  counts,
  onlinePaymentsStep,
  onlinePaymentsContext,
  assistant,
  isOnline,
  storeId,
}: SidebarSetupChecklistProps) => {
  const t = useTranslations("dashboard.home");
  const tCommon = useTranslations("common");
  const reducedMotion = useReducedMotion() ?? false;
  const { items, completedCount, progress, nextStep } = getSetupChecklistItems({
    counts,
    onlinePaymentsStep,
    onlinePaymentsContext,
  });
  const hasActiveProduct = counts.activeProductCount > 0;
  // Read after mount: the server never knows, so it renders the list and a
  // put-away list leaves on hydration rather than flashing in later.
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(dismissKey(storeId)) === "1");
    } catch {
      /* storage blocked: the list stays */
    }
  }, [storeId]);
  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(dismissKey(storeId), "1");
    } catch {
      /* private mode: hidden for this visit */
    }
  };
  const { state, isMobile } = useSidebar();
  // Folded sidebar: only the ring shows, the title comes as a tooltip.
  const isFolded = state === "collapsed" && !isMobile;
  const [open, setOpen] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(nextStep?.key ?? null);

  useEffect(() => {
    // The list opens on its own right after the welcome moment; never on a
    // phone, where the sidebar is a closed sheet.
    const openOnDesktop = () => {
      if (window.matchMedia("(min-width: 768px)").matches) setOpen(true);
    };
    window.addEventListener(WELCOME_OVERLAY_COMPLETED_EVENT, openOnDesktop);
    return () => {
      window.removeEventListener(WELCOME_OVERLAY_COMPLETED_EVENT, openOnDesktop);
    };
  }, []);

  if (!nextStep || dismissed || !isSetupListShown(counts)) return null;

  return (
    <SidebarMenuItem>
      <Popover open={open} onOpenChange={setOpen}>
        <SidebarMenuButton
          size="lg"
          tooltip={t("setup.title")}
          // Folded, the ring is all that shows: the tooltip's words name the button.
          aria-label={
            isFolded ? `${t("setup.title")} ${completedCount}/${items.length}` : undefined
          }
          render={<PopoverTrigger />}
          /* A warm sky of its own (the Terre cuite Ciel, live, the stone's
             warmth) under an umber veil, edged by a line, lifted on hover and
             while its list is open; a card (16px), not a pill. White words
             (ink tokens turned white here), the ring's arc white. */
          className="shadow-card hover:shadow-raised data-popup-open:shadow-raised relative isolate h-auto overflow-hidden corner-xl py-m text-white group-data-[collapsible=icon]:corner-full [--foreground:#fff] [--success-ink:#fff] hover:bg-transparent hover:text-white data-open:hover:bg-transparent [&_svg]:text-white/70 hover:[&_svg]:text-white"
        >
          {/* The veil keeps the white words above 4.5:1 at the sky's lightest
              pixel, by day and by night (one picture for both). */}
          <Ciel
            animated
            className="pointer-events-none absolute inset-0 -z-1 rounded-[inherit]"
            name="terreCuite"
            veil="oklch(0.22 0.04 45 / 72%)"
          />
          <SetupProgressRing progress={progress} />
          {!isFolded && (
            <>
              <span className="flex min-w-0 flex-1 flex-col text-left">
                <span className="flex items-baseline gap-s text-body-m font-heavy">
                  {t("setup.title")}
                  <span className="text-foreground/75 text-body-s font-medium tabular-nums">
                    {completedCount}/{items.length}
                  </span>
                </span>
                <span className="text-foreground/75 line-clamp-2 text-body-s">
                  {t(`setup.steps.${nextStep.key}`)}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0" />
            </>
          )}
        </SidebarMenuButton>
        <PopoverPopup side="right" align="end" sideOffset={12} className="w-80">
          {/* The popup's own 8px inset, nothing added: the rows' words line up
              with the title, 16px from the edge. */}
          <div className="space-y-xs">
            <div className="px-m pt-s pb-xs">
              <p className="text-body-m font-heavy">{t("setup.title")}</p>
              <p className="text-muted-foreground text-body-s">{t("setup.description")}</p>
            </div>
            <ul className="space-y-xxs">
              {items.map((item) => {
                const isExpanded = !item.completed && expandedKey === item.key;
                return (
                  <SetupChecklistStep
                    key={item.key}
                    item={item}
                    isCurrent={item.key === nextStep.key}
                    isExpanded={isExpanded}
                    hasActiveProduct={hasActiveProduct}
                    isOnline={isOnline}
                    reducedMotion={reducedMotion}
                    onToggle={() => setExpandedKey(isExpanded ? null : item.key)}
                  />
                );
              })}
            </ul>
            {assistant && (
              // Set apart from the steps: an offer, not a step, on the
              // assistants' Prune sky, live while the list is open (the
              // button's own sky holds still meanwhile), under a veil that
              // keeps its white words readable; its corner concentric with
              // the popup's (16 − 8px). The marks keep their grey edge only:
              // the page's cut-out ring would draw a second, white one here.
              <div className="relative isolate mt-s flex flex-col gap-m overflow-hidden corner-m p-l">
                <Ciel
                  animated
                  className="pointer-events-none absolute inset-0 -z-1"
                  name="prune"
                  veil="oklch(0.24 0.06 300 / 55%)"
                />
                <AgentLogos className="[&>li]:ring-0" />
                <AgentAssistantOption {...assistant} />
              </div>
            )}
          </div>
        </PopoverPopup>
      </Popover>
      {/* Put away: the list is guidance, never a lasting card (prod showed it
          on the home only while the store was new). White on its sky; folded
          to the rail, only the ring shows and nothing to close. */}
      {!isFolded && (
        <SidebarMenuAction
          showOnHover
          onClick={dismiss}
          aria-label={tCommon("close")}
          className="top-s right-s text-white/80 hover:bg-white/15 hover:text-white"
        >
          <X />
        </SidebarMenuAction>
      )}
    </SidebarMenuItem>
  );
};
