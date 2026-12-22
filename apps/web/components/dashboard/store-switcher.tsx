"use client";

import { useMemo, useState } from "react";

import Image from "next/image";
import Link from "next/link";

import { useMutation } from "@tanstack/react-query";
import { RotateCcw, Share2 } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Command,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverPopup,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  toastManager,
} from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import {
  AdminShieldIcon,
  BuildingIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  CopyIcon,
  OpenInNewIcon,
  PlusIcon,
} from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { useDashboardPathname } from "@/components/dashboard/dashboard-local-navigation";
import { useInstanceConfig } from "@/components/instance-provider";
import { useStoreShare } from "@/contexts/store-share-context";
import { isStaleBuildError } from "@/lib/app-version/stale-build";
import { accountMutations } from "@/lib/queries/account.queries";
import { canOptimizeImage } from "@/lib/storage/image-optimizer";

function StoreLogo({
  logoUrl,
  name,
  size = "md",
  className,
}: {
  logoUrl: string | null;
  name: string;
  size?: "sm" | "md";
  className?: string;
}) {
  // A logo that fails to load (a deleted file, a dead host) falls back to the
  // initial: the row never shows a broken image and its alt text.
  const [failed, setFailed] = useState(false);
  // A square-ish logo (a photo, a round badge) fills its tile edge to edge, cut
  // at the corners like any picture; a wide wordmark stays whole, centred on white.
  const [fillsTile, setFillsTile] = useState(false);
  // md is exactly the two text lines beside it (name line-m + meta line-s), so
  // a row pads the same above the tile as to its left, and follows the editor.
  const dimensions =
    size === "sm" ? "size-6 corner-s" : "size-[calc(var(--line-m)+var(--line-s))] corner-m";

  if (logoUrl && !failed) {
    // Every logo sits in the same tile: wide marks centred on white, square
    // ones filling it, so both line up as one column.
    return (
      <div
        className={cn(
          "bg-card shadow-hairline relative shrink-0 overflow-hidden",
          dimensions,
          className,
        )}
      >
        <Image
          src={logoUrl}
          unoptimized={!canOptimizeImage(logoUrl)}
          alt=""
          fill
          className={fillsTile ? "object-cover" : "object-contain p-xxs"}
          sizes={size === "sm" ? "40px" : "48px"}
          onLoad={(event) => {
            const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
            const ratio = height > 0 ? width / height : 0;
            setFillsTile(ratio >= 0.8 && ratio <= 1.25);
          }}
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden
      className={cn(
        // Neutral, not Outremer: an initial is a placeholder, not a choice.
        // Back office: the same white tile as a logo, so every row lines up.
        "bg-muted in-[.theme-lagon]:bg-card in-[.theme-lagon]:shadow-hairline text-foreground flex shrink-0 items-center justify-center font-medium",
        dimensions,
        size === "sm" ? "text-body-xs" : "text-body-m",
        className,
      )}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

interface StoreWithRole {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  onboardingCompleted: boolean;
  role: "owner" | "member" | "platform_admin";
}

interface StoreSwitcherProps {
  stores: StoreWithRole[];
  currentStoreId: string;
  /**
   * `card` (default): a white card of its own, edged by a hairline. `embedded`:
   * flat, for a container that already is the card (the sidebar's store card).
   */
  appearance?: "card" | "embedded";
  /** Extra classes for the trigger, e.g. room kept for an action beside it. */
  className?: string;
  /**
   * The store's public page, listed at the top of the menu: its address, the
   * links that open it and the copy action. The sidebar keeps a one-click
   * "open" icon on the row; everything else about the page lives here.
   */
  storefront?: StoreSwitcherStorefront;
}

export interface StoreSwitcherStorefront {
  /** Shown as plain text, e.g. "maison-pointure.louez.io". */
  host: string | null;
  links: { label: string; href: string }[];
  copyUrl: string;
}

const STORE_LINK_COPIED_MS = 1600;

function getStoreSwitchDestination(pathname: string, onboardingCompleted: boolean): string {
  if (!onboardingCompleted) {
    return "/onboarding";
  }

  const pathSegments = pathname.split("/").filter(Boolean);

  if (pathSegments[0] === "onboarding") {
    return "/dashboard";
  }

  if (pathSegments[0] !== "dashboard") {
    return "/dashboard";
  }

  const dashboardSection = pathSegments[1];
  return dashboardSection ? `/dashboard/${dashboardSection}` : "/dashboard";
}

/**
 * The store's second line, quiet: the role in grey, and only a setup left to
 * finish gets a colour. Repeated on every row, an orange role turned the list
 * into a wall of warnings.
 */
function StoreMeta({
  store,
  t,
}: {
  store: StoreWithRole;
  t: ReturnType<typeof useTranslations<"dashboard.storeSwitcher">>;
}) {
  return (
    <span className="text-muted-foreground flex min-w-0 items-center gap-s text-body-s font-regular">
      {store.role === "platform_admin" && <AdminShieldIcon className="size-3" aria-hidden />}
      <span className="shrink-0">{t(`roles.${store.role}`)}</span>
      {!store.onboardingCompleted && (
        <>
          <span aria-hidden className="bg-warning-ink size-1 shrink-0 corner-full" />
          <span className="text-warning-ink truncate">{t("onboardingIncomplete")}</span>
        </>
      )}
    </span>
  );
}

/**
 * A row of the menu's actions: the storefront links above, the footer below.
 * Their icons stay stone: Outremer is kept for the store you are in (its tick).
 * One inset on every side (p-m), so the icon sits as far from the left edge
 * as from the top. Each section pads by p-xs and the popup itself by nothing,
 * so every icon, tile and label of the menu starts on one column: xs + m.
 */
const MENU_ACTION =
  "text-foreground/85 hover:bg-accent hover:text-foreground focus-visible:ring-ring ease-lagon flex w-full min-w-0 items-center gap-l corner-m p-m text-left text-body-m font-medium transition-colors duration-100 outline-hidden focus-visible:ring-2";

export function StoreSwitcher({
  stores,
  currentStoreId,
  appearance = "card",
  className,
  storefront,
}: StoreSwitcherProps) {
  const t = useTranslations("dashboard.storeSwitcher");
  const tSidebar = useTranslations("dashboard.sidebar");
  const tErrors = useTranslations("errors");
  const share = useStoreShare();
  const { copy: copyStoreLink, copied: linkCopied } = useCopyToClipboard({
    timeout: STORE_LINK_COPIED_MS,
  });
  const pathname = useDashboardPathname();
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const { mutate: switchStore, isPending } = useMutation(accountMutations.switchStore());

  const currentStore = stores.find((s) => s.id === currentStoreId);

  // The store you are in heads the list, ticked: opening the menu first says
  // where you are, then where you can go.
  const filteredStores = useMemo(() => {
    const query = searchQuery.toLowerCase();
    const matching = query
      ? stores.filter((store) => store.name.toLowerCase().includes(query))
      : stores;
    return [
      ...matching.filter((store) => store.id === currentStoreId),
      ...matching.filter((store) => store.id !== currentStoreId),
    ];
  }, [stores, searchQuery, currentStoreId]);

  const handleStoreSelect = (storeId: string) => {
    if (storeId === currentStoreId) {
      setOpen(false);
      return;
    }

    const selectedStore = stores.find((store) => store.id === storeId);
    if (!selectedStore) return;

    switchStore(
      { storeId },
      {
        onSuccess: () => {
          const nextPath = getStoreSwitchDestination(pathname, selectedStore.onboardingCompleted);
          setOpen(false);

          // Force a full navigation so TanStack Query cache from previous store
          // does not leak into the next store context on same-route switches.
          window.location.assign(nextPath);
        },
        // A refused or failed switch must say so: the menu otherwise just stops
        // spinning and stays on the current store, as if nothing was asked.
        // One of an older build than the server's: the new-version notice says so.
        onError: (error) => {
          if (isStaleBuildError(error)) return;
          toastManager.add({ title: tErrors("generic"), type: "error" });
        },
      },
    );
  };

  // Standalone instances host a single store: creating another one and the
  // multi-store view are platform features and disappear from the menu.
  const { standalone } = useInstanceConfig();
  const showMultiStore = !standalone && stores.length >= 2;
  const showCreateStore = !standalone;
  // Development only: walk the onboarding again on this store (see /dev/onboarding-replay).
  const showReplayOnboarding = process.env.NODE_ENV === "development" && Boolean(currentStoreId);

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setSearchQuery("");
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            role="combobox"
            aria-expanded={open}
            aria-label={t("selectStore")}
            className={cn(
              // One inset on every side: the back office's button size pads
              // the sides wider (px-xl), restated under its scope to lose.
              // 16px card, 8px inset, the 8px-cornered logo tile: concentric.
              "h-auto w-full [&>span]:w-full justify-between p-m in-[.theme-lagon]:p-m",
              // The chevron's glyph is narrow in its 16px box: a wider right
              // inset (xl) gives it the same air on its right as above it.
              "pr-xl in-[.theme-lagon]:pr-xl",
              // In the rail: the logo alone, wearing a small white switch badge
              // on its corner (below) in place of the row's chevron.
              "group-data-[collapsible=icon]:w-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-zero group-data-[collapsible=icon]:in-[.theme-lagon]:p-zero",
              appearance === "card"
                ? // A white card on the stone ground, flat: a hairline at rest,
                  // a darker one on hover and while the menu is open.
                  "bg-card shadow-hairline hover:bg-card hover:shadow-hairline-hover aria-expanded:bg-card aria-expanded:shadow-hairline-hover in-[.theme-lagon]:corner-xl"
                : // The card around it already answers hover (its hairline).
                  // Restated under the back-office scope so it replaces the
                  // ghost button's stone hover rather than racing it.
                  "in-[.theme-lagon]:hover:bg-transparent in-[.theme-lagon]:aria-expanded:bg-transparent in-[.theme-lagon]:corner-xl",
              className,
            )}
            disabled={isPending}
          />
        }
      >
        <div className="flex min-w-0 items-center gap-l w-full group-data-[collapsible=icon]:w-auto">
          <span className="relative shrink-0">
            <StoreLogo
              logoUrl={currentStore?.logoUrl || null}
              name={currentStore?.name || "?"}
              size="md"
              /* In the rail, the 40px of the rail's other tiles (the setup
                 ring, the tabs), still an 8px logo tile. */
              className="group-data-[collapsible=icon]:size-10"
            />
            {/* Rail only: the switch, as a white disc over the logo's corner. */}
            <span
              aria-hidden
              className={cn(
                "absolute -right-1.5 -bottom-1 hidden size-4 items-center justify-center",
                "corner-full",
                "bg-background shadow-card text-muted-foreground",
                "group-data-[collapsible=icon]:flex",
              )}
            >
              <ChevronsUpDownIcon className="size-2.5" />
            </span>
          </span>
          <div className="flex min-w-0 flex-col items-start group-data-[collapsible=icon]:hidden">
            <span className="w-full truncate text-body-m font-medium">
              {currentStore?.name || t("selectStore")}
            </span>
            {/* Embedded in the compact store card, the row is the name and,
                once the store has a public page, a live dot: the role and the
                setup state are in the menu's store list. */}
            {currentStore && appearance === "embedded" && storefront && (
              <span className="text-muted-foreground flex items-center gap-s text-body-s">
                <span
                  aria-hidden
                  className="bg-success ring-success/20 size-1.5 corner-full ring-3"
                />
                {t("online")}
              </span>
            )}
            {currentStore && appearance === "card" && <StoreMeta store={currentStore} t={t} />}
          </div>
        </div>
        <ChevronsUpDownIcon className="ml-m size-4 shrink-0 opacity-50 group-data-[collapsible=icon]:hidden" />
      </PopoverTrigger>
      {/* The viewport's own padding is dropped: each section below pads by
          p-xs, the same on every side, and its rows by p-m. */}
      <PopoverPopup className="w-[19.5rem] *:p-zero" align="start" sideOffset={8}>
        {storefront && (
          /* The public page in one line: its address opens it, the icon
             copies it. Extra pages (a reeent listing) follow as plain rows.
             The row is the hover surface, the copy button inside it. */
          <div className="border-border/70 flex flex-col gap-xxs edge-b-s p-xs">
            {storefront.links.map((link, index) => (
              <div
                key={link.href}
                className="group/link ease-lagon flex items-center corner-m pr-xxs transition-colors duration-100 hover:bg-accent"
              >
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  title={link.label}
                  className={cn(
                    MENU_ACTION,
                    "flex-1 hover:bg-transparent group-hover/link:text-foreground",
                  )}
                >
                  <OpenInNewIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                  <span className="truncate">
                    {index === 0 && storefront.host ? storefront.host : link.label}
                  </span>
                  <span className="sr-only">{link.label}</span>
                </a>
                {index === 0 && (
                  <Tooltip>
                    {/* 36px row, 32px button: a 2px inset, so 8px - 2px = a
                        6px corner, concentric with the row (no pill). */}
                    <TooltipTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={tSidebar("copyStoreLink")}
                          onClick={() => {
                            void copyStoreLink(storefront.copyUrl);
                          }}
                          className="text-muted-foreground corner-s in-[.theme-lagon]:corner-s in-[.theme-lagon]:hover:bg-well-hover"
                        />
                      }
                    >
                      {/* The tick replaces the icon in place: the menu stays
                          open, so the confirmation shows where you clicked. */}
                      {linkCopied ? (
                        <CheckIcon className="text-success animate-enter size-4" aria-hidden />
                      ) : (
                        <CopyIcon className="size-4" aria-hidden />
                      )}
                      <span aria-live="polite" className="sr-only">
                        {linkCopied ? tSidebar("storeLinkCopied") : ""}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="top">{tSidebar("copyStoreLink")}</TooltipContent>
                  </Tooltip>
                )}
              </div>
            ))}
            {share.url && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  share.open();
                }}
                className={MENU_ACTION}
              >
                <Share2 className="text-muted-foreground size-4 shrink-0" aria-hidden />
                {tSidebar("shareStore")}
              </button>
            )}
          </div>
        )}
        <Command open filter={null} autoHighlight={false} keepHighlight={false}>
          {stores.length > 5 && (
            /* The field's addon draws the icon 10px in from its box: px-xxs
               puts it on the menu's column (xs + m). */
            <div className="edge-b-s px-xxs py-s">
              <CommandInput
                placeholder={t("searchStores")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          )}
          <CommandList className="max-h-[300px] not-empty:p-xs">
            {filteredStores.length === 0 && searchQuery && (
              <div className="text-muted-foreground py-xxl text-center text-body-m">
                {t("noStoresFound")}
              </div>
            )}
            <CommandGroup className="flex flex-col gap-xs">
              <CommandGroupLabel className="px-s">{t("yourStores")}</CommandGroupLabel>
              {filteredStores.map((store) => {
                const isCurrent = store.id === currentStoreId;
                return (
                  <CommandItem
                    key={store.id}
                    value={store.name}
                    onClick={() => handleStoreSelect(store.id)}
                    aria-current={isCurrent || undefined}
                    className={cn("cursor-pointer gap-l p-s", isCurrent && "bg-accent/60")}
                  >
                    <StoreLogo logoUrl={store.logoUrl} name={store.name} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span
                        title={store.name}
                        className={cn(
                          "truncate text-body-m",
                          isCurrent && "text-foreground font-heavy",
                        )}
                      >
                        {store.name}
                      </span>
                      <StoreMeta store={store} t={t} />
                    </div>
                    {isCurrent && (
                      <CheckIcon className="text-primary size-4 shrink-0" aria-hidden />
                    )}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
        {(showMultiStore || showCreateStore || showReplayOnboarding) && (
          /* Out of the scrolling list: the way to another view or a new
             store stays in sight however long the list is. */
          <div className="border-border/70 flex flex-col gap-xxs edge-t-s p-xs">
            {showMultiStore && (
              // Links, not router.push: the app opens these pages full screen.
              <Link href="/multi-store" onClick={() => setOpen(false)} className={MENU_ACTION}>
                <BuildingIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                <span className="truncate">{t("multiStoreView")}</span>
              </Link>
            )}
            {showCreateStore && (
              <Link
                href="/onboarding?new=true"
                onClick={() => setOpen(false)}
                className={MENU_ACTION}
              >
                <PlusIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                <span className="truncate">{t("createNewStore")}</span>
              </Link>
            )}
            {showReplayOnboarding && (
              // A development tool, never shipped: its label stays unlocalised.
              <a
                href={`/dev/onboarding-replay?store=${currentStoreId}`}
                onClick={() => setOpen(false)}
                className={MENU_ACTION}
              >
                <RotateCcw className="text-muted-foreground size-4 shrink-0" aria-hidden />
                <span className="truncate">Rejouer l'onboarding (dev)</span>
              </a>
            )}
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
