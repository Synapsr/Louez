"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

/** The title row, as on Produits: the page's one filled button on the right. */
export const CustomersPageHeading = ({ readOnly = false }: { readOnly?: boolean }) => {
  const t = useTranslations("dashboard.customers");
  const tCommon = useTranslations("common");
  return (
    <PageHeader>
      <PageHeaderContent>
        <PageHeaderTitle>{t("title")}</PageHeaderTitle>
        <PageHeaderDescription className="sm:text-body-l">{t("description")}</PageHeaderDescription>
      </PageHeaderContent>
      {/* "Ajouter" is the tab bar's "+" on a phone. */}
      <PageHeaderActions className="hidden sm:flex">
        <Button
          disabled={readOnly}
          render={
            readOnly ? undefined : <Link href="/dashboard/customers/new?source=customers_page" />
          }
        >
          <Plus className="mr-m h-4 w-4" />
          {tCommon("add")}
        </Button>
      </PageHeaderActions>
    </PageHeader>
  );
};
