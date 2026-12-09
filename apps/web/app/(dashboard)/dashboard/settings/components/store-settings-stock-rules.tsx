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
    <section aria-labelledby={titleId} className="bg-muted/40 rounded-lg border p-4">
      <h3 id={titleId} className="text-sm font-medium">
        {t("title")}
      </h3>
      <dl className="mt-3 grid gap-3">
        {rows.map(({ id, icon: Icon, label, description }) => (
          <div key={id} data-stock-rule={id} className="flex items-start gap-3">
            <Icon className="text-muted-foreground mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div className="space-y-0.5">
              <dt className="text-sm font-medium">{label}</dt>
              <dd className="text-muted-foreground text-sm">{description}</dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
};
