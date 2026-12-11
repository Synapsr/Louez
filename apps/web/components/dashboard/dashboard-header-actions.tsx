"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { ChevronDown, Lock, PackagePlus, Plus, Share2, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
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
import { ButtonGroup, ButtonGroupSeparator } from "@louez/ui/components/button-group";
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
   * One button in two parts, joined in a `ButtonGroup`: "+ Nouvelle
   * réservation", and a narrow chevron for the other creations. Both halves
   * are the main action's ink pill (`Button` default), lifting a step of ink
   * on hover; a lighter ink seam parts them. At the plan's limit they turn
   * into the white outline pill, with the lock. A group rather than
   * `SplitButton`: the main half stays a link (opens in a new tab, carries
   * the header's `source`) under its shortcut's tooltip.
   */
  const segmentVariant = isAtReservationLimit ? "outline" : "default";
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
  // 40px, the height of the search, the bell and the assistant beside it.
  const newReservationButton = isAtReservationLimit ? (
    <Button
      variant={segmentVariant}
      size="lg"
      onClick={handleCreateReservation}
      className="in-[.theme-lagon]:px-xl"
    >
      {newReservationLabel}
    </Button>
  ) : (
    <Button
      variant={segmentVariant}
      size="lg"
      render={<Link href="/dashboard/reservations/new?source=dashboard_header" />}
      className="in-[.theme-lagon]:px-xl"
    >
      {newReservationLabel}
    </Button>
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
      <div className="ml-auto flex shrink-0 items-center gap-m">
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
        <TooltipProvider>
          <ButtonGroup className="hidden md:inline-flex">
            <Tooltip>
              <TooltipTrigger render={newReservationButton} />
              <TooltipContent shortcut={createReservationShortcut.label}>
                {t("shortcuts.actions.createReservation")}
              </TooltipContent>
            </Tooltip>
            <ButtonGroupSeparator className={cn(!isAtReservationLimit && "bg-primary-hover")} />
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant={segmentVariant}
                          size="icon-lg"
                          aria-label={t("headerMenu.more")}
                        />
                      }
                    />
                  }
                >
                  <ChevronDown className="size-4 opacity-90" />
                </TooltipTrigger>
                <TooltipContent>{t("headerMenu.more")}</TooltipContent>
              </Tooltip>
              {createMenuItems}
            </DropdownMenu>
          </ButtonGroup>
        </TooltipProvider>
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
