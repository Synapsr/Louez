"use client";

import { useId } from "react";

import { useTranslations } from "next-intl";

import { Label, Switch } from "@louez/ui";

interface CustomerExportOptionsProps {
  onlyPeriod: boolean;
  onOnlyPeriodChange: (value: boolean) => void;
  includeSensitive: boolean;
  onIncludeSensitiveChange: (value: boolean) => void;
}

/** Every customer or those created over the period, and the sensitive fields. */
export const CustomerExportOptions = ({
  onlyPeriod,
  onOnlyPeriodChange,
  includeSensitive,
  onIncludeSensitiveChange,
}: CustomerExportOptionsProps) => {
  const t = useTranslations("dashboard.settings.export.customers");
  const id = useId();
  return (
    <>
      <div className="flex items-center justify-between gap-l">
        <Label htmlFor={`${id}-period`} className="text-body-m font-regular">
          {t("onlyPeriod")}
        </Label>
        <Switch id={`${id}-period`} checked={onlyPeriod} onCheckedChange={onOnlyPeriodChange} />
      </div>
      <div className="flex items-start justify-between gap-l">
        <div className="space-y-xxs">
          <Label htmlFor={`${id}-sensitive`} className="text-body-m font-regular">
            {t("includeSensitive")}
          </Label>
          <p className="text-muted-foreground text-body-s">{t("includeSensitiveWarning")}</p>
        </div>
        <Switch
          id={`${id}-sensitive`}
          checked={includeSensitive}
          onCheckedChange={onIncludeSensitiveChange}
        />
      </div>
    </>
  );
};
