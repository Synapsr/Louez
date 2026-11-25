"use client";

import { useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { cn } from "@louez/utils";

import { PanelSegmentedControl } from "@/components/online-store/panel/panel-segmented-control";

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
              <div className="flex flex-col gap-2">
                <PanelSegmentedControl
                  aria-label={t("publication")}
                  value={isActive ? "active" : "draft"}
                  onChange={(value) => field.handleChange(value as ProductFormValues["status"])}
                  options={[
                    { value: "active", label: t("statusActive") },
                    { value: "draft", label: t("statusDraft") },
                  ]}
                />
                <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  <span
                    aria-hidden
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      isActive ? "bg-emerald-500" : "bg-muted-foreground/40",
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
