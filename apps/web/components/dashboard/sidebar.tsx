"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import Gleap from "gleap";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";

import { authClient } from "@louez/auth/client";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Logo,
  LogoIcon,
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
  CrownIcon,
  DownloadIcon,
  HelpLineIcon,
  LogoutIcon,
  OpenInNewIcon,
  UserCircleIcon,
} from "@louez/ui/icons";

// import { ReferralSidebarWidget } from '@/components/dashboard/referral-sidebar-widget';
import { UserAvatar } from "@/components/dashboard/shared/user-avatar";
import { useInstanceConfig } from "@/components/instance-provider";
import { AppTile } from "@/components/dashboard/app-tile";
import { useInstallPromptEntry } from "@/components/dashboard/install-prompt";
import { SidebarSetupChecklist } from "@/components/dashboard/setup/sidebar-setup-checklist";
import type { OnlinePaymentsContext } from "@/components/dashboard/setup/use-setup-checklist-items";
import type { McpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import type { OnlinePaymentsStep, SetupProgressCounts } from "@/lib/dashboard/setup-progress";
import { usePushPrimerEntry } from "@/components/dashboard/push-primer";
import { ReservationsPausedSidebarItem } from "@/components/dashboard/reservations-paused-sidebar-item";
import { SidebarLink } from "@/components/dashboard/sidebar-link";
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
  /** The setup list, shown in compact form until every step is done. */
  setup: {
    counts: SetupProgressCounts;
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
    <SidebarHeader className="gap-3 px-0.5 max-md:px-2">
      <div className="flex min-w-0 items-center gap-2 group-data-[collapsible=icon]:flex-col group-data-[state=expanded]:pl-3 max-md:pl-2">
        {/* The wordmark is an unlabelled SVG: the link needs a name (WCAG 4.1.2). */}
        <SidebarLink
          href="/dashboard"
          aria-label={tNavigation("home")}
          className="flex min-w-0 items-center gap-2"
        >
          <Logo className="h-5 w-auto shrink-0 group-data-[collapsible=icon]:hidden" />
          <LogoIcon className="hidden size-8 shrink-0 group-data-[collapsible=icon]:block" />
        </SidebarLink>
        <PlanBadge planSlug={planSlug} />
      </div>
      {/* The store card, like « Mise en route »: a card of the ground
          itself, the stone a step darker edged by a line, lifted on hover
          and while the menu is open. In the rail it is the logo tile alone. */}
      <div className="bg-sidebar-accent shadow-card hover:shadow-raised has-[[aria-expanded=true]]:shadow-raised ease-lagon relative mx-auto w-fit rounded-2xl transition-shadow duration-150 group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:shadow-none group-data-[collapsible=icon]:hover:shadow-none group-data-[collapsible=icon]:has-[[aria-expanded=true]]:shadow-none group-data-[state=expanded]:w-full max-md:w-full">
        <StoreSwitcher
          stores={stores}
          currentStoreId={currentStoreId}
          appearance="embedded"
          storefront={storefront ?? undefined}
          /* Room for the "open" icon between the name and the chevron: it is
             a sibling laid over the row, not nested in the switcher button. */
          className={cn(storefront && "[&>svg:last-child]:ml-10")}
        />
        {storefront && (
          <Tooltip>
            <TooltipTrigger
              render={
                <SidebarLink
                  href={storefront.primaryHref}
                  target="_blank"
                  className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring ease-lagon absolute top-1/2 right-8 flex size-7 -translate-y-1/2 items-center justify-center rounded-full transition-colors duration-150 outline-hidden group-data-[collapsible=icon]:hidden focus-visible:ring-2"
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

const UserMenu = ({
  userId,
  userEmail,
  userImage,
  isPlatformAdmin,
}: {
  userId: string;
  userEmail: string;
  userImage?: string | null;
  isPlatformAdmin?: boolean;
}) => {
  const t = useTranslations("dashboard.settings.accountSettings");
  const tAuth = useTranslations("auth");
  // The platform admin area is billing only (app/admin): absent when billing is off.
  const { billingEnabled } = useInstanceConfig();
  // Main's nudges to install the app and turn on push, as menu entries: fixed
  // rows in the footer pushed the nav up and cut its icons. Their dialogs
  // live beside the menu so they stay open once it closes.
  const install = useInstallPromptEntry();
  const push = usePushPrimerEntry();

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
              className="hover:bg-sidebar-accent aria-expanded:bg-sidebar-accent min-w-0 *:w-full h-12 w-full justify-start gap-3 px-2 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:px-0"
            />
          }
        >
          <UserAvatar src={userImage} seed={userId} size={32} />
          <span className="truncate min-w-0 text-left text-sm font-medium group-data-[collapsible=icon]:hidden">
            {userEmail}
          </span>
        </DropdownMenuTrigger>
        {/* Opens upward from the footer, a breath away from the avatar. */}
        <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-64">
          {/* Who is signed in: the rail hides the email, the menu says it. */}
          <div className="flex items-center gap-3 px-2.5 pt-2 pb-2.5">
            <UserAvatar
              src={userImage}
              seed={userId}
              size={36}
              className="ring-popover shadow-card ring-2"
            />
            <p className="text-foreground min-w-0 truncate text-sm font-semibold" title={userEmail}>
              {userEmail}
            </p>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<SidebarLink href="/dashboard/account" />}>
            <UserCircleIcon />
            {t("title")}
          </DropdownMenuItem>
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
              className="group/install bg-card shadow-card data-highlighted:bg-card data-highlighted:shadow-hairline-hover mx-1 my-2 items-start gap-3.5 rounded-[16px] p-4 transition-shadow duration-150 ease-lagon"
              onClick={install.open}
            >
              <AppTile size={44} />
              <span className="flex min-w-0 flex-col items-start">
                <span className="text-foreground text-sm font-semibold">{install.title}</span>
                <span className="text-muted-foreground mt-1 text-xs leading-snug">
                  {install.subtitle}
                </span>
                <span className="bg-action text-action-foreground group-data-highlighted/install:bg-action-hover mt-3.5 inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-[background-color,scale] duration-150 ease-lagon group-active/install:scale-[0.98]">
                  <DownloadIcon className="text-action-foreground! size-3.5 opacity-100!" />
                  {install.action}
                </span>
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
        </DropdownMenuContent>
      </DropdownMenu>
      {install.dialog}
      {push.dialog}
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
  const pathname = usePathname();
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
        <SidebarFooter className="md:px-0.5">
          {/* Utilities, not destinations: in the rail they stay bare icons in
              a centred 40px square, their name in the tooltip. Stated from
              here (descendant selector) so it outranks the tile defaults. */}
          <SidebarMenu className="group-data-[collapsible=icon]:[&_[data-sidebar=menu-button]]:mx-auto group-data-[collapsible=icon]:[&_[data-sidebar=menu-button]]:size-10! group-data-[collapsible=icon]:[&_[data-sidebar=menu-button]]:py-0! group-data-[collapsible=icon]:[&_[data-sidebar=menu-button]>span:last-child]:sr-only">
            {reservationsPaused && <ReservationsPausedSidebarItem />}
            <SidebarSetupChecklist
              counts={setup.counts}
              storeSlug={storeSlug ?? ""}
              onlinePaymentsStep={setup.onlinePaymentsStep}
              onlinePaymentsContext={setup.onlinePaymentsContext}
              assistant={setup.assistant}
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
          />
        </SidebarFooter>
        {/* <SidebarRail /> */}
      </UISidebar>
    </TooltipProvider>
  );
};

function PlanBadge({ planSlug }: { planSlug?: string }) {
  const plan = planSlug || "pay_as_you_go";

  const planConfig: Record<string, { label: string; className: string; icon: React.ReactNode }> = {
    pro: {
      label: "Pro",
      className: "bg-muted text-foreground hover:bg-accent",
      icon: <AccentSparklesIcon className="h-3 w-3" />,
    },
    ultra: {
      label: "Ultra",
      // The top plan as the promo pill (ink), not a gold tint.
      className: "bg-badge-promo-background text-badge-promo-foreground hover:bg-badge-promo-background/90",
      icon: <CrownIcon className="h-3 w-3" />,
    },
  };

  // Pay-as-you-go (the default) shows no plan badge next to the logo — only the
  // paid tiers get a badge.
  const config = planConfig[plan];
  if (!config) return null;

  return (
    <Link
      href="/dashboard/settings/subscription"
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition-colors group-data-[collapsible=icon]:hidden",
        config.className,
      )}
    >
      {config.icon}
      {config.label}
    </Link>
  );
}
