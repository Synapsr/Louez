"use client";

import { useTranslations } from "next-intl";

import type { StoreSwitcherStorefront } from "@/components/dashboard/store-switcher";
import { useStorefrontUrl } from "@/hooks/use-storefront-url";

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
export const useStorefrontEntry = ({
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
