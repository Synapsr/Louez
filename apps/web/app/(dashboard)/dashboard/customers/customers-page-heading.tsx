"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

/** The title row, as on Produits: the page's one filled button on the right. */
export const CustomersPageHeading = ({ readOnly = false }: { readOnly?: boolean }) => {
  const t = useTranslations("dashboard.customers");
  const tCommon = useTranslations("common");
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("description")}</p>
      </div>
      {/* "Ajouter" is the tab bar's "+" on a phone. */}
      <Button
        className="hidden shrink-0 sm:inline-flex"
        disabled={readOnly}
        render={readOnly ? undefined : <Link href="/dashboard/customers/new?source=customers_page" />}
      >
        <Plus className="mr-2 h-4 w-4" />
        {tCommon("add")}
      </Button>
    </div>
  );
};
