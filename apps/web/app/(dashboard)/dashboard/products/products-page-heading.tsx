"use client";

import type { MouseEventHandler } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Lock, Plus } from "lucide-react";
import { Button } from "@louez/ui";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { NewFeatureBadge } from "@/components/dashboard/new-feature-badge";

export const ProductsPageHeading = ({
  readOnly = false,
  isAtLimit = false,
  onUpgrade,
  onAddProduct,
}: {
  readOnly?: boolean;
  isAtLimit?: boolean;
  onUpgrade?: () => void;
  onAddProduct?: MouseEventHandler<HTMLAnchorElement>;
}) => {
  const t = useTranslations("dashboard.products");
  return (
    // The title and its action stay on one row, the add button shrinking to
    // an icon on a phone, as before the PageHeader.
    <PageHeader className="flex-nowrap">
      <PageHeaderContent>
        <PageHeaderTitle>{t("title")}</PageHeaderTitle>
        <PageHeaderDescription className="sm:text-body-l">{t("description")}</PageHeaderDescription>
      </PageHeaderContent>
      <PageHeaderActions className="flex-nowrap">
        {isAtLimit ? (
          <>
            <Button
              disabled={readOnly}
              size="icon"
              className="sm:hidden"
              onClick={onUpgrade}
              title={t("addProduct")}
            >
              <Lock className="h-4 w-4" />
            </Button>
            <Button disabled={readOnly} className="hidden sm:inline-flex" onClick={onUpgrade}>
              <Lock className="mr-m h-4 w-4" />
              {t("addProduct")}
            </Button>
          </>
        ) : (
          <>
            <Button
              disabled={readOnly}
              size="icon"
              className="sm:hidden"
              // The badge adds screen reader text, so the name has to be explicit.
              aria-label={t("addProduct")}
              title={t("addProduct")}
              render={
                readOnly ? undefined : (
                  <Link href="/dashboard/products/new" onClick={onAddProduct} />
                )
              }
            >
              <Plus className="h-4 w-4" />
              {/* Inset inside the primary fill: the default dot colour is the
                    button's own background, so it needs the inverse token. */}
              {!readOnly && (
                <NewFeatureBadge
                  className="absolute top-1 right-1 bg-primary-foreground"
                  featureId="product-creation-flow-redesign"
                  mode="dot"
                />
              )}
            </Button>
            <Button
              disabled={readOnly}
              className="hidden sm:inline-flex"
              render={
                readOnly ? undefined : (
                  <Link href="/dashboard/products/new" onClick={onAddProduct} />
                )
              }
            >
              <Plus className="mr-m h-4 w-4" />
              {t("addProduct")}
              {!readOnly && (
                <NewFeatureBadge
                  className="bg-primary-foreground text-primary"
                  featureId="product-creation-flow-redesign"
                />
              )}
            </Button>
          </>
        )}
      </PageHeaderActions>
    </PageHeader>
  );
};
