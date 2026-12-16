"use client";

import { useLocale, useTranslations } from "next-intl";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";

export interface PricingBand {
  from: number;
  to: number | null;
  priceCents: number;
}

interface PayAsYouGoPricingProps {
  flatRateCents: number | null;
  bands: PricingBand[];
  currency: string;
}

/**
 * The pay-as-you-go tariff as a settings section: one row per tier of the graduated
 * ladder, its rate on the right, or the one flat rate. Shared by the usage summary
 * and the activation preview.
 */
export function PayAsYouGoPricing({ flatRateCents, bands, currency }: PayAsYouGoPricingProps) {
  const t = useTranslations("dashboard.settings.subscription.payAsYouGo");
  const locale = useLocale();

  const money = (cents: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(cents / 100);

  return (
    <SettingsSection
      title={t("pricingTitle")}
      description={
        flatRateCents !== null ? t("pricingFlatDescription") : t("pricingTiersDescription")
      }
    >
      {flatRateCents !== null ? (
        <SettingsRow
          layout="inline"
          label={t("perLocation")}
          control={
            <span className="text-body-m font-medium tabular-nums">{money(flatRateCents)}</span>
          }
        />
      ) : (
        bands.map((band) => (
          <SettingsRow
            key={band.from}
            layout="inline"
            label={
              band.to === null
                ? t("bandFromAbove", { from: band.from })
                : t("bandRange", { from: band.from, to: band.to })
            }
            control={
              <span className="text-body-m font-medium whitespace-nowrap tabular-nums">
                {money(band.priceCents)} {t("perLocationShort")}
              </span>
            }
          />
        ))
      )}
    </SettingsSection>
  );
}
