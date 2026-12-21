"use client";

import Link from "next/link";

import Gleap from "gleap";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";

import { authClient } from "@louez/auth/client";
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  Sidebar as UISidebar,
} from "@louez/ui";
import {
  AccentSparklesIcon,
  AdminShieldIcon,
  BellIcon,
  DownloadIcon,
  HelpLineIcon,
  LogoutIcon,
  OpenInNewIcon,
} from "@louez/ui/icons";

// import { ReferralSidebarWidget } from '@/components/dashboard/referral-sidebar-widget';
import {
  useDashboardLocalNavigation,
  useDashboardPathname,
} from "@/components/dashboard/dashboard-local-navigation";
import { UserAvatar } from "@/components/dashboard/shared/user-avatar";
import { useInstanceConfig } from "@/components/instance-provider";
import { AppTile } from "@/components/dashboard/app-tile";
import { UltraMark } from "@/components/dashboard/ultra/ultra-mark";
import { useInstallPromptEntry } from "@/components/dashboard/install-prompt";
import { SidebarPromptItem } from "@/components/dashboard/sidebar-prompt-item";
import { SidebarSetupChecklist } from "@/components/dashboard/setup/sidebar-setup-checklist";
import type { OnlinePaymentsContext } from "@/components/dashboard/setup/setup-checklist-items";
import type { McpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import type { OnlinePaymentsStep, SetupProgressCounts } from "@/lib/dashboard/setup-progress";
import { usePushPrimerEntry } from "@/components/dashboard/push-primer";
import { ReservationsPausedSidebarItem } from "@/components/dashboard/reservations-paused-sidebar-item";
import { SidebarLink } from "@/components/dashboard/sidebar-link";
import { LouezLockup } from "@/components/shared/louez-lockup";
import { StoreSwitcher, type StoreSwitcherStorefront } from "@/components/dashboard/store-switcher";
import { ThemeMenuSub } from "@/components/dashboard/theme-toggle";
import { WhatsNewSidebarItem } from "@/components/dashboard/whats-new-sidebar-item";
import { LanguageMenuSub } from "@/components/ui/language-switcher";

import { useReservationPolling } from "@/contexts/reservation-polling-context";
import { useStorefrontUrl } from "@/hooks/use-storefront-url";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";
import { cn } from "@/lib/utils";
import { DashboardNavigation } from "./dashboard-navigation";

interface StoreWithRole {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  onboardingCompleted: boolean;
  role: "owner" | "member" | "platform_admin";
}

interface DashboardSidebarProps {
  stores: StoreWithRole[];
  currentStoreId: string;
  storeSlug?: string;
  userId: string;
  userEmail: string;
  userImage?: string | null;
  planSlug?: string;
  isPlatformAdmin?: boolean;
  /**
   * null = paid AI credits disabled for this deployment: no wallet entry.
   * `credits` null = unlimited allowance (no count worth showing).
   * A zero count stays silent until the store has actually spent a credit.
   */
  aiCredits?: { low: boolean; credits: number | null; hasUsedCredits: boolean } | null;
  /** Public reeent listing of the store, null while it is not published there. */
  marketplaceListingUrl: string | null;
  /** The store signed up from the reeent consumer marketplace (ADR 010). */
  isFromReeent: boolean;
  /** The card gate pauses new reservations and the viewer can open the billing page. */
  reservationsPaused: boolean;
  /** The setup list, shown in compact form while the store is new and a step is left. */
  setup: {
    counts: SetupProgressCounts;
    /** The storefront is public (isStorefrontPublic). */
    isOnline: boolean;
    onlinePaymentsStep: OnlinePaymentsStep;
    onlinePaymentsContext: OnlinePaymentsContext;
    /** Where an assistant connects, while the home still offers one; null otherwise. */
    assistant: McpEndpoint | null;
  };
}

/** "https://maison-pointure.louez.io/" → "maison-pointure.louez.io". */
const toDisplayHost = (url: string) => {
  try {
    const { host, pathname } = new URL(url);
    return `${host}${pathname === "/" ? "" : pathname}`;
  } catch {
    return url;
  }
};

/**
 * The store's public page(s), as the switcher menu lists them and as the
 * row's "open" icon targets them. A store that came from reeent has no Louez
 * storefront to promote: its marketplace listing is its public page, and
 * there is nothing to open until that listing goes live.
 */
const useStorefrontEntry = ({
  storeSlug,
  marketplaceListingUrl,
  isFromReeent,
}: {
  storeSlug?: string;
  marketplaceListingUrl: string | null;
  isFromReeent: boolean;
}): (StoreSwitcherStorefront & { primaryHref: string; primaryLabel: string }) | null => {
  const t = useTranslations("dashboard.sidebar");
  const { getAbsoluteUrl } = useStorefrontUrl(storeSlug ?? "");

  if (isFromReeent) {
    if (!marketplaceListingUrl) return null;
    return {
      host: null,
      links: [{ label: t("openReeentListing"), href: marketplaceListingUrl }],
      copyUrl: marketplaceListingUrl,
      primaryHref: marketplaceListingUrl,
      primaryLabel: t("viewOnReeent"),
    };
  }

  if (!storeSlug) return null;
  const storefrontUrl = getAbsoluteUrl();

  return {
    host: toDisplayHost(storefrontUrl),
    links: [
      { label: t("openStorefront"), href: storefrontUrl },
      ...(marketplaceListingUrl
        ? [{ label: t("openReeentListing"), href: marketplaceListingUrl }]
        : []),
    ],
    copyUrl: storefrontUrl,
    primaryHref: storefrontUrl,
    primaryLabel: t("viewStore"),
  };
};

/**
 * The store card: one compact row — the store you work in, an icon that opens
 * its public page in one click, and the switcher chevron. The page's address,
 * its other links and "copy the link" live in the switcher menu, so the row
 * stays a name and two quiet icons. Collapsed to the rail, the card dissolves
 * into the store logo.
 */
const StoreHeader = ({
  stores,
  currentStoreId,
  storeSlug,
  planSlug,
  marketplaceListingUrl,
  isFromReeent,
}: {
  stores: StoreWithRole[];
  currentStoreId: string;
  storeSlug?: string;
  planSlug?: string;
  marketplaceListingUrl: string | null;
  isFromReeent: boolean;
}) => {
  const storefront = useStorefrontEntry({ storeSlug, marketplaceListingUrl, isFromReeent });
  const tNavigation = useTranslations("dashboard.navigation");

  return (
    <SidebarHeader className="gap-l px-xxs max-md:px-m md:group-data-[state=expanded]:pt-0">
      {/* The login page's lockup, the plan badge pushed to the row's end. Its
          left inset is the store card's and the nav rows' (m), so the mark,
          the store tile and the nav icons start on one column; the badge
          ends on the card's outer edge (no right inset). In the rail, the
          mark alone. Beside the content panel the row is the panel header's
          band: its height (h-14, dashboard-content-frame.tsx), from the
          panel's top (the column's inner xs pulled back), so the lockup
          centres on the breadcrumb's line. */}
      <div className="flex min-w-0 items-center justify-between gap-m group-data-[collapsible=icon]:flex-col group-data-[state=expanded]:pl-m max-md:pl-m md:group-data-[state=expanded]:-mt-xs md:group-data-[state=expanded]:h-14">
        {/* The link is named for where it goes, not for the lockup (WCAG 4.1.2). */}
        <SidebarLink
          href="/dashboard"
          aria-label={tNavigation("home")}
          className="flex min-w-0 items-center"
        >
          <LouezLockup
            className="group-data-[collapsible=icon]:h-8"
            markClassName="group-data-[collapsible=icon]:size-8"
            wordmarkClassName="group-data-[collapsible=icon]:hidden"
          />
        </SidebarLink>
        <PlanBadge planSlug={planSlug} />
      </div>
      {/* The store card, like « Mise en route »: a card of the ground
          itself, the stone a step darker edged by a line; on hover and while
          the menu is open only its edge darkens (subtle, no lift). In the rail it is the logo tile alone. */}
      <div
        className={cn(
          "relative w-fit",
          "mx-auto corner-xl",
          "bg-accent shadow-card ease-lagon transition-shadow duration-150",
          "hover:shadow-hairline-hover",
          "has-[[aria-expanded=true]]:shadow-hairline-hover",
          "group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:shadow-none group-data-[collapsible=icon]:hover:shadow-none group-data-[collapsible=icon]:has-[[aria-expanded=true]]:shadow-none",
          "group-data-[state=expanded]:w-full",
          "max-md:w-full",
        )}
      >
        <StoreSwitcher
          stores={stores}
          currentStoreId={currentStoreId}
          appearance="embedded"
          storefront={storefront ?? undefined}
          /* Room for the "open" icon between the name and the chevron: it is
             a sibling laid over the row, not nested in the switcher button.
             Its 16px glyph sits one m (8px) before the chevron's: the 28px
             hit box is offset by its own 6px inset so the glyphs, not the
             boxes, are spaced. The button wraps its content in a span: the
             chevron is that span's last child. */
          className={cn(
            storefront && "[&>span>svg:last-child]:ml-[calc(var(--space-m)*2+1rem+0.375rem)]",
          )}
        />
        {storefront && (
          <Tooltip>
            <TooltipTrigger
              render={
                <SidebarLink
                  href={storefront.primaryHref}
                  target="_blank"
                  className="text-muted-foreground hover:text-foreground hover:bg-foreground/10 focus-visible:ring-ring ease-lagon absolute top-1/2 right-[calc(var(--space-xl)+var(--space-m)+1rem-0.375rem)] flex size-7 -translate-y-1/2 items-center justify-center corner-s transition-colors duration-150 outline-hidden group-data-[collapsible=icon]:hidden focus-visible:ring-2"
                />
              }
            >
              <OpenInNewIcon className="size-4" aria-hidden />
              <span className="sr-only">{storefront.primaryLabel}</span>
            </TooltipTrigger>
            <TooltipContent side="bottom">{storefront.primaryLabel}</TooltipContent>
          </Tooltip>
        )}
      </div>
    </SidebarHeader>
  );
};

type InstallEntry = ReturnType<typeof useInstallPromptEntry>;
type PushEntry = ReturnType<typeof usePushPrimerEntry>;

const UserMenu = ({
  userId,
  userEmail,
  userImage,
  isPlatformAdmin,
  install,
  push,
}: {
  userId: string;
  userEmail: string;
  userImage?: string | null;
  isPlatformAdmin?: boolean;
  install: InstallEntry;
  push: PushEntry;
}) => {
  const t = useTranslations("dashboard.settings.accountSettings");
  const tAuth = useTranslations("auth");
  // The platform admin area is billing only (app/admin): absent when billing is off.
  const { billingEnabled } = useInstanceConfig();
  // A shell outside the app (the demo) has nobody signed in to sign out.
  const local = useDashboardLocalNavigation();
  // The nudges to install the app and turn on push also sit here, beside
  // their footer rows; their dialogs live in the sidebar so they stay open
  // once the menu closes.

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              /* Folded to the rail, the email is hidden: the avatar alone has
                 no name for screen readers without this. */
              aria-label={userEmail}
              className={cn(
                "min-w-0 h-12 w-full justify-start gap-l",
                /* The same 8px inset as the nav rows, so the avatar sits on
                   their icon column. The Lagon button pads px-xl under
                   `in-[.theme-lagon]:`, which outranks a bare px-m. */
                "px-m in-[.theme-lagon]:px-m",
                "hover:bg-accent aria-expanded:bg-accent *:w-full group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:px-zero",
              )}
            />
          }
        >
          <UserAvatar src={userImage} seed={userId} size={32} />
          <span className="truncate min-w-0 text-left text-body-m font-medium group-data-[collapsible=icon]:hidden">
            {userEmail}
          </span>
        </DropdownMenuTrigger>
        {/* Opens upward from the footer, a breath away from the avatar. */}
        <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-64">
          {/* Who is signed in, and the way to their account: one row that
              hovers like the others (the rail hides the email, the menu says
              it). The avatar is the two text lines' height (line-m + line-s),
              so with py-l the row pads the same above it as to its left (12),
              its avatar on the other rows' icon column. */}
          <DropdownMenuItem
            render={<SidebarLink href="/dashboard/account" />}
            className="gap-l py-l"
          >
            <UserAvatar
              src={userImage}
              seed={userId}
              size={38}
              className="ring-card shadow-card shrink-0 ring-2"
            />
            <span className="flex min-w-0 flex-col">
              <span className="text-foreground truncate text-body-m font-heavy" title={userEmail}>
                {userEmail}
              </span>
              <span className="text-muted-foreground text-body-s">{t("title")}</span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <ThemeMenuSub />
          <LanguageMenuSub />
          {push.visible && (
            <DropdownMenuItem onClick={push.open}>
              <BellIcon />
              {push.label}
            </DropdownMenuItem>
          )}
          {install.visible && (
            // The offer as a card, its own block (no separators around it):
            // the app's tile, why, and the action drawn as the ink pill. Flat:
            // highlighted, the card's hairline darkens and its pill lifts a
            // step of ink; nothing moves. The whole card is the menu item.
            <DropdownMenuItem
              className={cn(
                "group/install flex-col items-stretch gap-m",
                /* A row like the others: full width (no side margin, which
                   overflowed the popover), the rows' 12px inset on every
                   side and their radius. */
                "my-xs corner-l p-m",
                "bg-card shadow-card transition-shadow duration-150 ease-lagon",
                "data-highlighted:bg-card data-highlighted:shadow-hairline-hover",
              )}
              onClick={install.open}
            >
              <span className="flex items-start gap-l">
                <AppTile size={44} />
                <span className="flex min-w-0 flex-col items-start">
                  <span className="text-foreground text-body-m font-heavy">{install.title}</span>
                  <span className="text-muted-foreground mt-xs text-body-s">
                    {install.subtitle}
                  </span>
                </span>
              </span>
              {/* The action spans the card's width under the text; inside a
                  rounded rectangle it is a rounded rectangle too (concentric:
                  the card's corner minus its 12px inset, floored at corner-s). */}
              <span
                className={cn(
                  "flex h-8 w-full items-center justify-center gap-s",
                  "corner-s px-xl",
                  "text-body-m font-medium",
                  "bg-primary text-primary-foreground transition-[background-color,scale] duration-150 ease-lagon",
                  "group-data-highlighted/install:bg-primary-hover group-active/install:scale-[0.98]",
                )}
              >
                <DownloadIcon className="text-primary-foreground! size-3.5 opacity-100!" />
                {install.action}
              </span>
            </DropdownMenuItem>
          )}
          {isPlatformAdmin && billingEnabled && (
            <>
              {/* The install card is a block of its own: no rule under it. */}
              {!install.visible && <DropdownMenuSeparator />}
              <DropdownMenuItem render={<SidebarLink href="/admin" />}>
                <AdminShieldIcon />
                {t("administration")}
              </DropdownMenuItem>
            </>
          )}
          {!local && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() =>
                  authClient.signOut({
                    fetchOptions: {
                      onSuccess: () => {
                        window.location.href = "/login";
                      },
                    },
                  })
                }
                className="cursor-pointer"
              >
                <LogoutIcon />
                {tAuth("logout")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
};

/** Opens the Gleap widget — a button, not a route, but it reads as a nav row. */
const HelpButton = () => {
  const t = useTranslations("dashboard.sidebar");

  return (
    <SidebarMenuItem>
      <SidebarMenuButton onClick={() => Gleap.open()} tooltip={t("help")}>
        <HelpLineIcon />
        <span>{t("help")}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
};

export const DashboardSidebar = ({
  stores,
  currentStoreId,
  storeSlug,
  userId,
  userEmail,
  userImage,
  planSlug,
  isPlatformAdmin,
  aiCredits = null,
  marketplaceListingUrl,
  isFromReeent,
  reservationsPaused,
  setup,
}: DashboardSidebarProps) => {
  const tNavigation = useTranslations("dashboard.navigation");
  const pathname = useDashboardPathname();
  const install = useInstallPromptEntry();
  const push = usePushPrimerEntry();
  // Requests waiting on the owner, refreshed with the reservations poll.
  const { pendingCount } = useReservationPolling();
  const balanceQuery = useQuery({
    ...aiCreditsQueries.balance(),
    enabled: aiCredits !== null,
  });
  const liveAiCredits = balanceQuery.data
    ? balanceQuery.data.enabled
      ? {
          low: balanceQuery.data.low,
          credits: balanceQuery.data.totalCredits,
          hasUsedCredits: balanceQuery.data.hasUsedCredits,
        }
      : null
    : aiCredits;

  return (
    <TooltipProvider>
      {/* On phones it opens from the tab bar's "Menu", as a bottom sheet. */}
      <UISidebar
        variant="inset"
        collapsible="icon"
        mobileSide="bottom"
        mobileTitle={tNavigation("menu")}
      >
        <StoreHeader
          stores={stores}
          currentStoreId={currentStoreId}
          storeSlug={storeSlug}
          planSlug={planSlug}
          marketplaceListingUrl={marketplaceListingUrl}
          isFromReeent={isFromReeent}
        />

        <DashboardNavigation
          pathname={pathname}
          aiCredits={liveAiCredits}
          pendingRequestCount={pendingCount}
        />
        {/* Same side inset as the nav rows: the setup block, the store card and
            the active tab line up on one width. */}
        <SidebarFooter className="md:px-xxs">
          {/* Utilities, not destinations: in the rail they stay bare icons in
              a centred 40px square, their name in the tooltip. Stated from
              here (descendant selector) so it outranks the tile defaults. */}
          <SidebarMenu className="gap-xs group-data-[collapsible=icon]:[&_[data-sidebar=menu-button]]:mx-auto group-data-[collapsible=icon]:[&_[data-sidebar=menu-button]]:size-10! group-data-[collapsible=icon]:[&_[data-sidebar=menu-button]]:py-zero! group-data-[collapsible=icon]:[&_[data-sidebar=menu-button]>span:last-child]:sr-only">
            {/* Prod's nudges: rows like the utilities, a dot on the icon
                and a × to put them away. */}
            {install.visible && (
              <SidebarPromptItem
                icon={DownloadIcon}
                label={install.label}
                onOpen={install.open}
                onDismiss={install.dismiss}
                dismissLabel={install.dismissLabel}
              />
            )}
            {push.visible && (
              <SidebarPromptItem
                icon={BellIcon}
                label={push.label}
                onOpen={push.open}
                onDismiss={push.dismiss}
                dismissLabel={push.dismissLabel}
              />
            )}
            {reservationsPaused && <ReservationsPausedSidebarItem />}
            <SidebarSetupChecklist
              counts={setup.counts}
              onlinePaymentsStep={setup.onlinePaymentsStep}
              onlinePaymentsContext={setup.onlinePaymentsContext}
              assistant={setup.assistant}
              isOnline={setup.isOnline}
            />
            <WhatsNewSidebarItem />
            <HelpButton />
          </SidebarMenu>
          {/* <ReferralSidebarWidget /> */}
          <UserMenu
            userId={userId}
            userEmail={userEmail}
            userImage={userImage}
            isPlatformAdmin={isPlatformAdmin}
            install={install}
            push={push}
          />
          {install.dialog}
          {push.dialog}
        </SidebarFooter>
        {/* <SidebarRail /> */}
      </UISidebar>
    </TooltipProvider>
  );
};

function PlanBadge({ planSlug }: { planSlug?: string }) {
  const plan = planSlug || "pay_as_you_go";

  // The top plan wears its own mark (components/dashboard/ultra), as on the plan page.
  if (plan === "ultra") {
    return (
      <Link
        href="/dashboard/settings/subscription"
        className="group-data-[collapsible=icon]:hidden"
      >
        <UltraMark />
      </Link>
    );
  }

  // Pro is the stone pill.
  const planConfig: Record<
    string,
    { label: string; icon: React.ReactNode; variant: "secondary" | "promo" }
  > = {
    pro: {
      label: "Pro",
      icon: <AccentSparklesIcon />,
      variant: "secondary",
    },
  };

  // Pay-as-you-go (the default) shows no plan badge next to the logo — only the
  // paid tiers get a badge.
  const config = planConfig[plan];
  if (!config) return null;

  return (
    <Badge
      variant={config.variant}
      render={<Link href="/dashboard/settings/subscription" />}
      className="group-data-[collapsible=icon]:hidden"
    >
      {config.icon}
      {config.label}
    </Badge>
  );
}
