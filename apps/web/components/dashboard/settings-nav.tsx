"use client";

import { type ComponentType, Fragment, type MouseEvent, useMemo, useState } from "react";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMessages, useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

import {
  Command,
  CommandCollection,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
  CommandSeparator,
} from "@louez/ui";
import {
  CommunicationLineIcon,
  CustomersLineIcon,
  OpenInNewIcon,
  ReservationsLineIcon,
  StoreLineIcon,
} from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { useInstanceConfig } from "@/components/instance-provider";

import {
  SETTINGS_NAVIGATION_GROUPS,
  SETTINGS_ROOT_HREF,
  type SettingsNavigationGroupId,
  type SettingsNavigationItem,
  type SettingsNavigationUnfinishedId,
  filterSettingsNavigationItems,
  opensOnlineStoreEditor,
} from "./settings-navigation.constants";
import { SettingsNavUnfinishedMarker } from "./settings-nav-unfinished-marker";
import { buildSettingsSearchHref } from "./util.settings-search-focus";
import {
  getMessageText,
  getSearchableMessageText,
  getSettingsSearchScore,
} from "./util.settings-search";

/**
 * One line icon per category (the main nav's set), not per entry: with some
 * twenty settings pages, an icon on every row made the list as loud as the
 * content next to it. The category icon is the landmark; the rows stay plain
 * text.
 */
const GROUP_ICONS: Record<SettingsNavigationGroupId, ComponentType<{ className?: string }>> = {
  store: StoreLineIcon,
  rental: ReservationsLineIcon,
  communication: CommunicationLineIcon,
  accountData: CustomersLineIcon,
};

/**
 * After the label of an entry that opens the full-screen online store editor:
 * the "other space" icon of « Voir ma boutique » (the sidebar's store card).
 * Decorative, the label already names the place.
 */
const OtherSpaceIcon = ({ href, className }: { href: string; className?: string }) =>
  opensOnlineStoreEditor(href) ? (
    <OpenInNewIcon
      aria-hidden
      className={cn("text-muted-foreground size-3.5 shrink-0", className)}
    />
  ) : null;

type SettingsSearchDocument = SettingsNavigationItem & {
  content: string;
  description: string;
  label: string;
};

type IndexedSettingsNavigationItem = SettingsSearchDocument & {
  score: number;
};

type SettingsSearchGroup = {
  items: IndexedSettingsNavigationItem[];
  value: string;
};

type SettingsNavProps = {
  isPlatformAdmin?: boolean;
  /** Louez's own billing bills this store now: its referral rewards are listed. */
  legacyBillingEnabled?: boolean;
  /** The viewer may see the billing pages of this store ("Facturation"). */
  billingPagesEnabled?: boolean;
  electronicInvoicingEnabled?: boolean;
  /** Pages whose feature was started and left unfinished: marked "À terminer". */
  unfinishedSetups?: readonly SettingsNavigationUnfinishedId[];
  /** The settings page on screen, where it is not the one in the address bar: a demo scene. */
  pathname?: string;
  /** Replaces every navigation of the menu and its search. */
  onNavigate?: (href: string) => void;
  /**
   * Below 1024 px, show the settings pages as an iOS-style list. The dashboard
   * shows it alone on the settings root (SettingsLayoutFrame); a demo scene,
   * which shows a page beside the menu, leaves it out.
   */
  mobileList?: boolean;
};

export const SettingsNav = ({
  isPlatformAdmin = false,
  legacyBillingEnabled = false,
  billingPagesEnabled = false,
  electronicInvoicingEnabled = true,
  unfinishedSetups = [],
  pathname: suppliedPathname,
  onNavigate,
  mobileList = true,
}: SettingsNavProps) => {
  const [searchQuery, setSearchQuery] = useState("");
  const currentPathname = usePathname();
  const pathname = suppliedPathname ?? currentPathname;
  const router = useRouter();
  const go = onNavigate ?? ((href: string) => router.push(href));
  const messages = useMessages();
  const t = useTranslations("dashboard.settings.settingsNavigation");

  const { billingEnabled } = useInstanceConfig();
  const availableItems = useMemo(
    () =>
      filterSettingsNavigationItems({
        billingEnabled,
        legacyBillingEnabled,
        billingPagesEnabled,
        electronicInvoicingEnabled,
        isPlatformAdmin,
      }),
    [
      billingEnabled,
      legacyBillingEnabled,
      billingPagesEnabled,
      isPlatformAdmin,
      electronicInvoicingEnabled,
    ],
  );

  const navigationGroups = useMemo(
    () =>
      SETTINGS_NAVIGATION_GROUPS.map((group) => ({
        group,
        items: availableItems.filter((item) => item.navigation && item.group === group),
      })),
    [availableItems],
  );

  const searchDocuments = useMemo(
    () =>
      availableItems.map((item) => ({
        ...item,
        content: getSearchableMessageText(messages, item.searchPaths),
        description: getMessageText(messages, item.descriptionPath),
        label: getMessageText(messages, item.labelPath),
      })),
    [availableItems, messages],
  );

  const searchGroups = useMemo(() => {
    if (!searchQuery.trim()) {
      return [];
    }

    const indexedItems = searchDocuments
      .map((item) => {
        const score = getSettingsSearchScore({ ...item, query: searchQuery });

        return score === null ? null : { ...item, score };
      })
      .filter((item): item is IndexedSettingsNavigationItem => item !== null)
      .sort((left, right) => left.score - right.score);

    // The group holding the best match comes first, so Enter opens it ("équipe"
    // is the team page, not the first of the pages that mention a team). Equal
    // matches keep the menu's order of the groups.
    return SETTINGS_NAVIGATION_GROUPS.map((group) => ({
      value: t(`groups.${group}`),
      items: indexedItems.filter((item) => item.group === group),
    }))
      .filter((group) => group.items.length > 0)
      .sort((left, right) => left.items[0].score - right.items[0].score);
  }, [searchDocuments, searchQuery, t]);

  const isActive = (href: string) => {
    // On a computer the root shows the company settings, their entry is lit.
    if (pathname === SETTINGS_ROOT_HREF) {
      return href === "/dashboard/settings/company";
    }

    return pathname.startsWith(href);
  };

  const hasSearch = searchQuery.trim().length > 0;

  const isUnfinished = (id: string) => unfinishedSetups.some((unfinishedId) => unfinishedId === id);

  const linkProps = (href: string) => ({
    href,
    prefetch: onNavigate ? false : undefined,
    onClick: onNavigate
      ? (event: MouseEvent<HTMLAnchorElement>) => {
          event.preventDefault();
          onNavigate(href);
        }
      : undefined,
  });

  const navigateToSearchMatch = (item: IndexedSettingsNavigationItem) => {
    go(buildSettingsSearchHref({ href: item.href, itemId: item.id, query: searchQuery }));
    setSearchQuery("");
  };

  return (
    <aside className="min-w-0 lg:h-full">
      {/* On a computer the menu fills its column and scrolls on its own, the
          search staying on top (SettingsLayoutFrame gives the column its height). */}
      <div className="lg:flex lg:h-full lg:flex-col">
        <Command
          open
          filter={null}
          items={searchGroups}
          value={searchQuery}
          onValueChange={setSearchQuery}
          itemToStringValue={(itemValue) => {
            if (
              typeof itemValue !== "object" ||
              itemValue === null ||
              !("label" in itemValue) ||
              typeof itemValue.label !== "string"
            ) {
              return "";
            }

            return itemValue.label;
          }}
        >
          <CommandInput
            className={cn(
              // A field's own border and background (CommandInput strips them for
              // the palette): bare, the search read as plain text over the menu. Its
              // focus too: a ring-coloured edge and a soft halo, not a hard ring.
              "border-input! bg-background! dark:bg-input/32! shadow-none has-focus-visible:border-ring! has-focus-visible:ring-[3px]! has-focus-visible:ring-ring/24",
            )}
            aria-label={t("search.label")}
            // The results list only shows while a query is typed; a combobox
            // must say so (axe aria-required-attr).
            aria-expanded={hasSearch}
            autoFocus={false}
            placeholder={t("search.placeholder")}
            showClear
            size="default"
          />

          {hasSearch && (
            <CommandPanel
              className={cn(
                "[clip-path:none]",
                // The menu's own gap under the search (mt-xxl): typing swaps the
                // menu for the results without the column jumping.
                "mx-zero mt-xxl corner-l edge-b-s",
                "not-has-[+[data-slot=command-footer]]:mb-zero not-has-[+[data-slot=command-footer]]:corner-b-l not-has-[+[data-slot=command-footer]]:[clip-path:none]",
              )}
            >
              <CommandEmpty>{t("search.noResults")}</CommandEmpty>
              <CommandList className="max-h-[calc(100dvh-17rem)]">
                {(group: SettingsSearchGroup, groupIndex: number) => (
                  <Fragment key={group.value}>
                    <CommandGroup items={group.items}>
                      {/* The first label sits as far from the card's top as the rows from its sides. */}
                      <CommandGroupLabel className={cn(groupIndex === 0 && "pt-zero")}>
                        {group.value}
                      </CommandGroupLabel>
                      <CommandCollection>
                        {(item: IndexedSettingsNavigationItem) => (
                          <CommandItem
                            key={item.id}
                            value={item}
                            className="items-start py-m"
                            onClick={() => navigateToSearchMatch(item)}
                          >
                            <span className="min-w-0">
                              <span className="flex items-center gap-s font-medium">
                                <span className="truncate">{item.label}</span>
                                <OtherSpaceIcon href={item.href} />
                              </span>
                              <span className="text-muted-foreground line-clamp-2 block text-body-s">
                                {item.description}
                              </span>
                            </span>
                          </CommandItem>
                        )}
                      </CommandCollection>
                    </CommandGroup>
                    {groupIndex < searchGroups.length - 1 && <CommandSeparator />}
                  </Fragment>
                )}
              </CommandList>
            </CommandPanel>
          )}
        </Command>

        {!hasSearch && (
          <>
            {mobileList && (
              <nav className="mt-xxl space-y-xxl lg:hidden" aria-label={t("label")}>
                {navigationGroups
                  .filter(({ items }) => items.length > 0)
                  .map(({ group, items }) => {
                    const GroupIcon = GROUP_ICONS[group];

                    return (
                      <section key={group} aria-labelledby={`settings-mobile-group-${group}`}>
                        <h2
                          id={`settings-mobile-group-${group}`}
                          className={cn(
                            "flex items-center gap-m",
                            "mb-m px-xs",
                            "text-body-m font-medium",
                            "text-foreground",
                          )}
                        >
                          <GroupIcon
                            aria-hidden
                            className="text-muted-foreground size-4.5 shrink-0"
                          />
                          {t(`groups.${group}`)}
                        </h2>
                        <ul className="bg-card divide-border/70 overflow-hidden corner-xl edge-s divide-y">
                          {items.map((item) => (
                            <li key={item.id}>
                              <Link
                                {...linkProps(item.href)}
                                className={cn(
                                  "flex min-h-12 items-center gap-l",
                                  "px-xl py-l",
                                  "text-body-m font-medium",
                                  "ease-lagon transition-colors duration-150",
                                  "hover:bg-muted active:bg-well-hover",
                                )}
                              >
                                <span className="flex min-w-0 flex-1 items-center gap-s">
                                  <span className="truncate">
                                    {getMessageText(messages, item.labelPath)}
                                  </span>
                                  <OtherSpaceIcon href={item.href} />
                                </span>
                                {isUnfinished(item.id) && <SettingsNavUnfinishedMarker />}
                                <ChevronRight
                                  className="text-muted-foreground/70 size-4 shrink-0"
                                  aria-hidden
                                />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
              </nav>
            )}

            <nav
              className={cn(
                "hidden min-h-0 overscroll-contain [scrollbar-width:thin]",
                "-mx-xs mt-xxl px-xs pb-m",
                "lg:block lg:overflow-y-auto",
              )}
              aria-label={t("label")}
            >
              <div className="space-y-xxl">
                {navigationGroups.map(({ group, items }) => {
                  const GroupIcon = GROUP_ICONS[group];
                  const groupActive = items.some((item) => isActive(item.href));

                  return (
                    <section key={group} aria-labelledby={`settings-group-${group}`}>
                      <h2
                        id={`settings-group-${group}`}
                        className={cn(
                          "flex items-center gap-m",
                          "mb-xs px-l",
                          "text-body-m font-medium",
                          "text-foreground",
                        )}
                      >
                        {/* The category holding the current page draws its
                            icon in Outremer, like the main nav's current row. */}
                        <GroupIcon
                          aria-hidden
                          className={cn(
                            "size-4.5 shrink-0",
                            groupActive ? "text-primary-ink" : "text-muted-foreground",
                          )}
                        />
                        {t(`groups.${group}`)}
                      </h2>
                      <div className="space-y-xxs">
                        {items.map((item) => {
                          const active = isActive(item.href);

                          return (
                            <Link
                              key={item.id}
                              {...linkProps(item.href)}
                              aria-current={active ? "page" : undefined}
                              /* Pills whose labels start under the category's
                                 label (12px + an 18px icon + 8px). The current
                                 page: a stone pill, its label in Outremer. */
                              className={cn(
                                "flex h-9 items-center",
                                "corner-full pr-l pl-[calc(var(--space-xxl)*5/3)]",
                                "text-body-m",
                                "ease-lagon transition-colors duration-150",
                                active
                                  ? "bg-accent text-primary-ink font-medium"
                                  : "text-muted-foreground hover:bg-accent hover:text-foreground font-medium",
                              )}
                            >
                              <span className="min-w-0 truncate">
                                {getMessageText(messages, item.labelPath)}
                              </span>
                              <OtherSpaceIcon href={item.href} className="ml-s" />
                              {isUnfinished(item.id) && <SettingsNavUnfinishedMarker />}
                            </Link>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            </nav>
          </>
        )}
      </div>
    </aside>
  );
};
