"use client";

import { useTranslations } from "next-intl";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@louez/ui";

import { SeasonSwatch } from "@/components/storefront/ui/season-swatch";
import { useStoreTimezone } from "@/contexts/store-context";
import { usePricingNow } from "@/hooks/use-pricing-now";
import type { StorefrontProductPricing } from "@/lib/storefront/storefront.types";
import {
  getStorefrontSeasonalRates,
  resolveDefaultSeasonalRateId,
} from "@/lib/utils/util.storefront-seasonal-pricing";

import { SeasonalRatePanel } from "./seasonal-rate-panel";

export const SeasonalRatesDisplay = ({ product }: { product: StorefrontProductPricing }) => {
  const t = useTranslations("storefront.seasonalPricing");
  const timezone = useStoreTimezone();
  const now = usePricingNow();
  const rates = getStorefrontSeasonalRates(product, { timezone, now });
  const defaultSeasonId = resolveDefaultSeasonalRateId(rates, { timezone, now });

  if (rates.length === 0 || !defaultSeasonId) return null;

  return (
    <Card data-seasonal-rates>
      <CardHeader>
        <CardTitle className="text-lg font-semibold leading-snug">{t("title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue={defaultSeasonId}>
          <TabsList variant="underline" className="w-full justify-start overflow-x-auto border-b">
            {rates.map((rate) => (
              <TabsTab key={rate.id} value={rate.id} className="shrink-0 gap-2 px-3 py-2">
                <SeasonSwatch toneIndex={rate.toneIndex} />
                <span>{rate.name ?? t("baseSeason")}</span>
              </TabsTab>
            ))}
          </TabsList>
          {rates.map((rate) => (
            <TabsPanel key={rate.id} value={rate.id}>
              <SeasonalRatePanel rate={rate} />
            </TabsPanel>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  );
};
