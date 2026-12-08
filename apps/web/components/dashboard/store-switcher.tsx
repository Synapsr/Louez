"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";

import { Share2 } from "lucide-react";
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
  toastManager,
} from "@louez/ui";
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

import { switchStore } from "@/app/(dashboard)/dashboard/actions";
import { useInstanceConfig } from "@/components/instance-provider";
import { useStoreShare } from "@/contexts/store-share-context";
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
  const dimensions = size === "sm" ? "size-6 rounded-md" : "size-8 rounded-lg";

  if (logoUrl && !failed) {
    // Every logo sits in the same white tile, centred: wide marks and square
    // ones line up as one column instead of spilling to the left.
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
          className="object-contain p-0.5"
          sizes={size === "sm" ? "40px" : "48px"}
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
        size === "sm" ? "text-[10px]" : "text-sm",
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
    <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs font-normal">
      {store.role === "platform_admin" && <AdminShieldIcon className="size-3" aria-hidden />}
      <span className="shrink-0">{t(`roles.${store.role}`)}</span>
      {!store.onboardingCompleted && (
        <>
          <span aria-hidden className="bg-badge-warning-foreground size-1 shrink-0 rounded-full" />
          <span className="text-badge-warning-foreground truncate">
            {t("onboardingIncomplete")}
          </span>
        </>
      )}
    </span>
  );
}

/**
 * A row of the menu's actions: the storefront links above, the footer below.
 * Their icons stay stone: Outremer is kept for the store you are in (its tick).
 */
const MENU_ACTION =
  "text-foreground/85 hover:bg-accent hover:text-foreground focus-visible:ring-ring ease-lagon flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors duration-100 outline-hidden focus-visible:ring-2";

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
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    if (!linkCopied) return;
    const timeout = window.setTimeout(() => setLinkCopied(false), STORE_LINK_COPIED_MS);
    return () => window.clearTimeout(timeout);
  }, [linkCopied]);
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isPending, startTransition] = useTransition();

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

    startTransition(async () => {
      // A refused or failed switch must say so: the menu otherwise just stops
      // spinning and stays on the current store, as if nothing was asked.
      const result = await switchStore(storeId).catch(() => null);
      if (!result?.success) {
        toastManager.add({ title: tErrors("generic"), type: "error" });
        return;
      }
      const nextPath = getStoreSwitchDestination(pathname, selectedStore.onboardingCompleted);
      setOpen(false);

      // Force a full navigation so TanStack Query cache from previous store
      // does not leak into the next store context on same-route switches.
      window.location.assign(nextPath);
    });
  };

  const handleCreateStore = () => {
    setOpen(false);
    router.push("/onboarding?new=true");
  };

  const handleMultiStoreView = () => {
    setOpen(false);
    router.push("/multi-store");
  };

  // Standalone instances host a single store: creating another one and the
  // multi-store view are platform features and disappear from the menu.
  const { standalone } = useInstanceConfig();
  const showMultiStore = !standalone && stores.length >= 2;
  const showCreateStore = !standalone;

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
              "h-auto w-full [&>span]:w-full justify-between p-2",
              // In the rail: the logo alone, wearing a small white switch badge
              // on its corner (below) in place of the row's chevron.
              "group-data-[collapsible=icon]:w-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0",
              appearance === "card"
                ? // A white card on the stone ground, flat: a hairline at rest,
                  // a darker one on hover and while the menu is open.
                  "bg-card shadow-hairline hover:bg-card hover:shadow-hairline-hover aria-expanded:bg-card aria-expanded:shadow-hairline-hover in-[.theme-lagon]:rounded-2xl"
                : // The card around it already answers hover (its hairline).
                  // Restated under the back-office scope so it replaces the
                  // ghost button's stone hover rather than racing it.
                  "in-[.theme-lagon]:hover:bg-transparent in-[.theme-lagon]:aria-expanded:bg-transparent in-[.theme-lagon]:rounded-2xl",
              className,
            )}
            disabled={isPending}
          />
        }
      >
        <div className="flex min-w-0 items-center gap-3 w-full group-data-[collapsible=icon]:w-auto">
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
              className="bg-background shadow-card text-muted-foreground absolute -right-1.5 -bottom-1 hidden size-4 items-center justify-center rounded-full group-data-[collapsible=icon]:flex"
            >
              <ChevronsUpDownIcon className="size-2.5" />
            </span>
          </span>
          <div className="flex min-w-0 flex-col items-start group-data-[collapsible=icon]:hidden">
            <span className="w-full truncate text-sm font-medium">
              {currentStore?.name || t("selectStore")}
            </span>
            {/* Embedded in the compact store card, the row is the name and,
                once the store has a public page, a live dot: the role and the
                setup state are in the menu's store list. */}
            {currentStore && appearance === "embedded" && storefront && (
              <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <span aria-hidden className="bg-success ring-success/20 size-1.5 rounded-full ring-3" />
                {t("online")}
              </span>
            )}
            {currentStore && appearance === "card" && <StoreMeta store={currentStore} t={t} />}
          </div>
        </div>
        <ChevronsUpDownIcon className="ml-2 size-4 shrink-0 opacity-50 group-data-[collapsible=icon]:hidden" />
      </PopoverTrigger>
      <PopoverPopup className="w-[19.5rem] *:pt-0" align="start" sideOffset={8}>
        {storefront && (
          /* The public page in one line: its address opens it, the icon
             copies it. Extra pages (a reeent listing) follow as plain rows. */
          <div className="border-border/70 flex flex-col gap-0.5 border-b p-1">
            {storefront.links.map((link, index) => (
              <div key={link.href} className="flex items-center gap-0.5">
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  title={link.label}
                  className={cn(MENU_ACTION, "flex-1")}
                >
                  <OpenInNewIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                  <span className="truncate">
                    {index === 0 && storefront.host ? storefront.host : link.label}
                  </span>
                  <span className="sr-only">{link.label}</span>
                </a>
                {index === 0 && (
                  <button
                    type="button"
                    aria-label={tSidebar("copyStoreLink")}
                    title={tSidebar("copyStoreLink")}
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(storefront.copyUrl)
                        .then(() => setLinkCopied(true));
                    }}
                    className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring ease-lagon flex size-8 shrink-0 items-center justify-center rounded-full transition-colors duration-100 outline-hidden focus-visible:ring-2 motion-safe:active:scale-95"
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
                  </button>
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
            <div className="border-b py-1.5">
              <CommandInput
                placeholder={t("searchStores")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          )}
          <CommandList className="max-h-[300px] not-empty:p-1">
            {filteredStores.length === 0 && searchQuery && (
              <div className="text-muted-foreground py-6 text-center text-sm">
                {t("noStoresFound")}
              </div>
            )}
            <CommandGroup>
              <CommandGroupLabel>{t("yourStores")}</CommandGroupLabel>
              {filteredStores.map((store) => {
                const isCurrent = store.id === currentStoreId;
                return (
                  <CommandItem
                    key={store.id}
                    value={store.name}
                    onClick={() => handleStoreSelect(store.id)}
                    aria-current={isCurrent || undefined}
                    className={cn("cursor-pointer gap-3 py-2", isCurrent && "bg-accent/60")}
                  >
                    <StoreLogo logoUrl={store.logoUrl} name={store.name} />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        title={store.name}
                        className={cn(
                          "truncate text-sm leading-tight",
                          isCurrent && "text-foreground font-semibold",
                        )}
                      >
                        {store.name}
                      </span>
                      <StoreMeta store={store} t={t} />
                    </div>
                    {isCurrent && <CheckIcon className="text-primary size-4 shrink-0" aria-hidden />}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
        {(showMultiStore || showCreateStore) && (
          /* Out of the scrolling list: the way to another view or a new
             store stays in sight however long the list is. */
          <div className="border-border/70 flex flex-col gap-0.5 border-t p-1">
            {showMultiStore && (
              <button type="button" onClick={handleMultiStoreView} className={MENU_ACTION}>
                <BuildingIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                <span className="truncate">{t("multiStoreView")}</span>
              </button>
            )}
            {showCreateStore && (
              <button type="button" onClick={handleCreateStore} className={MENU_ACTION}>
                <PlusIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                <span className="truncate">{t("createNewStore")}</span>
              </button>
            )}
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
