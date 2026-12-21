"use client";

import { useTranslations } from "next-intl";

import { OpenInNewIcon, StoreLineIcon } from "@louez/ui/icons";

import { GroupedListRow } from "@/components/dashboard/shared/grouped-list-row";
import { GroupedListSection } from "@/components/dashboard/shared/grouped-list-section";
import { StoreSwitcher } from "@/components/dashboard/store-switcher";
import { useStorefrontEntry } from "@/components/dashboard/use-storefront-entry";
import { useDashboardSidebarData } from "@/contexts/dashboard-sidebar-data-context";

/**
 * The sidebar's store card as the Menu's first group: the store you work in
 * (its switcher: other stores, a new one, the public page's links and its
 * copy), then its public page, opened in a new tab.
 */
export const MenuStoreSection = () => {
  const t = useTranslations("dashboard.navigation");
  const { stores, currentStoreId, storeSlug, marketplaceListingUrl, isFromReeent } =
    useDashboardSidebarData();
  const storefront = useStorefrontEntry({ storeSlug, marketplaceListingUrl, isFromReeent });

  return (
    <GroupedListSection label={t("store")}>
      <li>
        <StoreSwitcher
          stores={stores}
          currentStoreId={currentStoreId}
          appearance="embedded"
          storefront={storefront ?? undefined}
          /* A row of the card: its inset and its pressed state, square (the
             card clips the corners). Restated under the back-office scope,
             which sets the embedded switcher's own. */
          className="corner-none px-xl py-l in-[.theme-lagon]:corner-none in-[.theme-lagon]:px-xl in-[.theme-lagon]:py-l in-[.theme-lagon]:hover:bg-muted in-[.theme-lagon]:active:bg-well-hover"
        />
      </li>
      {storefront && (
        <GroupedListRow
          render={<a href={storefront.primaryHref} target="_blank" rel="noopener noreferrer" />}
          icon={StoreLineIcon}
          trailing={<OpenInNewIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />}
        >
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{storefront.primaryLabel}</span>
            {storefront.host && (
              <span className="text-muted-foreground truncate text-body-s font-regular">
                {storefront.host}
              </span>
            )}
          </span>
        </GroupedListRow>
      )}
    </GroupedListSection>
  );
};
