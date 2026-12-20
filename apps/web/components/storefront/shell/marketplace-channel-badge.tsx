import { getTranslations } from "next-intl/server";

import { Badge } from "@louez/ui";

interface MarketplaceChannelBadgeProps {
  marketplaceUrl?: string;
}

/**
 * Sales-channel pill shown next to the logo when the visitor came through
 * the marketplace. Links back to it when the instance knows its URL.
 */
export const MarketplaceChannelBadge = async ({ marketplaceUrl }: MarketplaceChannelBadgeProps) => {
  const t = await getTranslations("storefront.marketplaceShell");
  const badge = <Badge variant="tertiary">{t("marketplaceName")}</Badge>;

  return marketplaceUrl ? (
    <a href={marketplaceUrl} className="inline-flex min-h-11 items-center">
      {badge}
    </a>
  ) : (
    badge
  );
};
