"use client";

import Link from "next/link";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

/**
 * Under the customer form: the store's own fields, said where they would
 * show, with the way to add them (Settings > Customer fields), rather than a
 * bare link. For members who may change the settings only.
 */
export const CustomerCustomFieldsHint = () => {
  const t = useTranslations("dashboard.customers");
  return (
    <div className="flex flex-col gap-m corner-l bg-muted p-l sm:flex-row sm:items-center">
      <SlidersHorizontal aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 space-y-xxs">
        <p className="text-body-m font-medium">{t("form.customFieldsTitle")}</p>
        <p className="text-body-s text-muted-foreground">{t("form.customFieldsDescription")}</p>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="shrink-0 self-start sm:self-center"
        render={<Link href="/dashboard/settings/customer-fields" />}
      >
        {t("form.customizeFields")}
      </Button>
    </div>
  );
};
