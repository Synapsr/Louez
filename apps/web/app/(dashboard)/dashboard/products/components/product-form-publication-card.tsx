"use client";

import { useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { cn } from "@louez/utils";

import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import type { ProductFormComponentApi, ProductFormValues } from "../types";

interface ProductFormPublicationCardProps {
  form: ProductFormComponentApi;
}

/**
 * Whether the new product goes live on the storefront, first in the column:
 * one « Actif | Brouillon » strip (as « À la durée | Forfait »), what the
 * choice means under it. The create button follows the choice.
 */
export const ProductFormPublicationCard = ({ form }: ProductFormPublicationCardProps) => {
  const t = useTranslations("dashboard.products.form");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("publication")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form.Field name="status">
          {(field) => {
            const isActive = field.state.value !== "draft";
            return (
              <div className="flex flex-col gap-m">
                <SegmentedControl<NonNullable<ProductFormValues["status"]>>
                  fullWidth
                  aria-label={t("publication")}
                  value={isActive ? "active" : "draft"}
                  onValueChange={(value) => field.handleChange(value)}
                >
                  <SegmentedControlItem value="active">{t("statusActive")}</SegmentedControlItem>
                  <SegmentedControlItem value="draft">{t("statusDraft")}</SegmentedControlItem>
                </SegmentedControl>
                <p className="text-muted-foreground flex items-center gap-s text-body-s">
                  <span
                    aria-hidden
                    className={cn(
                      "size-2 shrink-0 corner-full",
                      isActive ? "bg-success" : "bg-muted-foreground/40",
                    )}
                  />
                  {isActive ? t("statusActiveDescription") : t("statusDraftDescription")}
                </p>
              </div>
            );
          }}
        </form.Field>
      </CardContent>
    </Card>
  );
};
