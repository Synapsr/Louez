"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { ChevronDown, Lock, PackagePlus, Plus, Share2, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { UpgradeModal } from "@/components/dashboard/upgrade-modal";
import { useStoreShare } from "@/contexts/store-share-context";
import { useKeyboardShortcutSequence } from "@/components/shared/keyboard-shortcuts-provider";

import type { LimitStatus } from "@/lib/plan-limits";

import { useChatDock } from "./ai-chat/chat-dock-context";
import { ChatQuickAccess } from "./ai-chat/chat-quick-access";
import { DashboardCommandPalette } from "./ai-chat/command-palette";
import { DashboardNotificationsButton } from "./dashboard-notifications-button";

export const DashboardHeaderActions = ({
  showAIChat,
  reservationLimits,
  planSlug,
  isPlatformAdmin = false,
  legacyBillingEnabled = false,
  billingPagesEnabled = false,
  electronicInvoicingEnabled = true,
}: {
  showAIChat: boolean;
  reservationLimits: LimitStatus;
  planSlug: string;
  isPlatformAdmin?: boolean;
  legacyBillingEnabled?: boolean;
  billingPagesEnabled?: boolean;
  electronicInvoicingEnabled?: boolean;
}) => {
  const t = useTranslations("dashboard");
  const router = useRouter();
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const isAtReservationLimit = reservationLimits.isAtLimit;
  const createReservationShortcut = useKeyboardShortcutSequence("createReservation");
  const share = useStoreShare();
  // The copilot, shown by `ChatDock` beside the page: the palette opens it,
  // the mascot and Cmd+Shift+K open and close it.
  const aiChat = useChatDock();

  const handleCreateReservation = () => {
    if (isAtReservationLimit) {
      setShowUpgradeModal(true);
      return;
    }

    router.push("/dashboard/reservations/new");
  };

  /**
   * One button in two parts: "+ Nouvelle réservation", and a narrow chevron
   * for the other creations. The shell carries the main action's look once
   * (the ink pill, flat), so the halves read as one control; each half lifts
   * a step of ink on hover. At the plan's limit it turns into the white
   * outline pill, with the lock.
   */
  // The wrapper clips its children (overflow-hidden), so the focus ring is
  // drawn inside each segment: a crisp white line on the ink button, the
  // Outremer ring on the white "limit reached" one (audit AA 2026-11-30).
  const segment = cn(
    "flex items-center transition-colors duration-150 ease-lagon outline-hidden focus-visible:ring-2 focus-visible:ring-inset",
    isAtReservationLimit ? "focus-visible:ring-ring" : "focus-visible:ring-action-foreground",
  );
  const segmentHover = isAtReservationLimit ? "hover:bg-accent" : "hover:bg-action-hover";
  // A tablet with the sidebar open leaves the header ~550px: the full label
  // then took the breadcrumb's room. Under 42rem of header the button says
  // « Nouvelle » (the calendar's own short label, beside the +) and screen
  // readers still hear the full one.
  const newReservationLabel = (
    <>
      {isAtReservationLimit ? <Lock className="size-4" /> : <Plus className="size-4" />}
      <span className="hidden @2xl/header:inline">{t("sidebar.newReservation")}</span>
      <span aria-hidden className="@2xl/header:hidden">
        {t("calendar.new")}
      </span>
      <span className="sr-only @2xl/header:hidden">{t("sidebar.newReservation")}</span>
    </>
  );
  const newReservationButton = isAtReservationLimit ? (
    <button
      type="button"
      onClick={handleCreateReservation}
      className={cn(segment, segmentHover, "gap-2 ps-4 pe-3.5")}
    >
      {newReservationLabel}
    </button>
  ) : (
    <Link
      href="/dashboard/reservations/new?source=dashboard_header"
      className={cn(segment, segmentHover, "gap-2 ps-4 pe-3.5")}
    >
      {newReservationLabel}
    </Link>
  );

  // The other things one creates in a hurry, and the store's share sheet.
  const createMenuItems = (
    // As wide as its longest line: at a fixed 14rem « Nouvelle réservation »
    // broke over two lines and its shortcut stacked « N » over « R ».
    <DropdownMenuContent align="end" className="w-max min-w-56 max-w-[calc(100vw-2rem)]">
      <DropdownMenuItem onClick={handleCreateReservation}>
        {isAtReservationLimit ? <Lock /> : <Plus />}
        {t("sidebar.newReservation")}
        <DropdownMenuShortcut>{createReservationShortcut.label}</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem render={<Link href="/dashboard/products/new" />}>
        <PackagePlus />
        {t("headerMenu.newProduct")}
      </DropdownMenuItem>
      <DropdownMenuItem render={<Link href="/dashboard/customers/new" />}>
        <UserPlus />
        {t("headerMenu.newCustomer")}
      </DropdownMenuItem>
      {share.url && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={share.open}>
            <Share2 />
            {t("headerMenu.shareStore")}
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuContent>
  );

  return (
    <>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <DashboardCommandPalette
          isPlatformAdmin={isPlatformAdmin}
          legacyBillingEnabled={legacyBillingEnabled}
          billingPagesEnabled={billingPagesEnabled}
          electronicInvoicingEnabled={electronicInvoicingEnabled}
          showAIChat={showAIChat}
          onCreateReservation={handleCreateReservation}
          onOpenAIChat={aiChat.openChat}
          onToggleAIChat={aiChat.toggleChat}
        />
        <DashboardNotificationsButton />
        {showAIChat && (
          <ChatQuickAccess
            open={aiChat.open}
            onToggle={aiChat.toggleChat}
            thinking={aiChat.thinking}
          />
        )}
        {/* Phones create from the tab bar's + (mobile-tab-bar.tsx). Hidden with
            CSS, not useIsMobile, so the first paint never flashes this button. */}
        <div
          className={cn(
            /* 40px, the height of the search, the bell and the assistant beside it. */
            "hidden h-10 items-stretch overflow-hidden rounded-full text-sm font-medium md:flex",
            isAtReservationLimit
              ? "bg-card text-foreground shadow-hairline"
              : "bg-action text-action-foreground",
          )}
        >
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger render={newReservationButton} />
              <TooltipContent className="flex items-center gap-3">
                <span>{t("shortcuts.actions.createReservation")}</span>
                <kbd className="bg-muted text-muted-foreground rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium">
                  {createReservationShortcut.label}
                </kbd>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <span
            aria-hidden
            className={cn(
              "my-2 w-px",
              isAtReservationLimit ? "bg-border" : "bg-action-foreground/20",
            )}
          />
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label={t("headerMenu.more")}
                  className={cn(segment, segmentHover, "ps-2.5 pe-3")}
                />
              }
            >
              <ChevronDown className="size-4 opacity-90" />
            </DropdownMenuTrigger>
            {createMenuItems}
          </DropdownMenu>
        </div>
      </div>
      <UpgradeModal
        open={showUpgradeModal}
        onOpenChange={setShowUpgradeModal}
        limitType="reservations"
        currentCount={reservationLimits.current}
        limit={reservationLimits.limit || 10}
        currentPlan={planSlug}
      />
    </>
  );
};
