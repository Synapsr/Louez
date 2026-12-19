"use client";

import { useId } from "react";

import { useTranslations } from "next-intl";

import { CalendarCheckIcon, ClockIcon, FileTextIcon } from "@louez/ui/icons";

interface StoreSettingsStockRulesProps {
  /** The form's current value, so the explanation follows the switch before saving. */
  pendingBlocksAvailability: boolean;
}

/** When each kind of reservation starts taking stock, spelled out next to the rules that decide it. */
export const StoreSettingsStockRules = ({
  pendingBlocksAvailability,
}: StoreSettingsStockRulesProps) => {
  const t = useTranslations("dashboard.settings.reservationSettings.stockRules");
  const titleId = useId();

  const rows = [
    { id: "quote", icon: FileTextIcon, label: t("quote"), description: t("quoteDescription") },
    {
      id: "pending",
      icon: ClockIcon,
      label: t("pending"),
      description: pendingBlocksAvailability ? t("pendingBlocks") : t("pendingAvailable"),
    },
    {
      id: "confirmed",
      icon: CalendarCheckIcon,
      label: t("confirmed"),
      description: t("confirmedDescription"),
    },
  ];

  return (
    // A note inside the rules card, not a box of its own: one level of frames.
    <section aria-labelledby={titleId} className="space-y-l">
      <h4 id={titleId} className="text-body-m font-medium">
        {t("title")}
      </h4>
      <dl className="grid gap-l">
        {rows.map(({ id, icon: Icon, label, description }) => (
          <div key={id} data-stock-rule={id} className="flex items-start gap-m">
            <Icon className="text-muted-foreground mt-xxs size-4 shrink-0" aria-hidden />
            <div className="min-w-0 space-y-xxs">
              <dt className="text-body-m font-medium">{label}</dt>
              <dd className="text-muted-foreground max-w-prose text-body-m">{description}</dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
};
