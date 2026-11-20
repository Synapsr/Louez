"use client";

import { useTranslations } from "next-intl";

import { Badge, Card, CardContent, CardHeader, CardTitle, Label, Radio } from "@louez/ui";

import type { ProductFormComponentApi, ProductFormValues } from "../types";

interface ProductFormPublicationCardProps {
  form: ProductFormComponentApi;
}

/** Whether the new product goes live on the storefront, asked before the preview. */
export const ProductFormPublicationCard = ({ form }: ProductFormPublicationCardProps) => {
  const t = useTranslations("dashboard.products.form");

  const publicationOptions = [
    {
      value: "active",
      label: t("statusActive"),
      description: t("statusActiveDescription"),
      recommended: true,
    },
    {
      value: "draft",
      label: t("statusDraft"),
      description: t("statusDraftDescription"),
      recommended: false,
    },
  ] as const;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("publication")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form.Field name="status">
          {(field) => (
            <form.RadioGroup
              aria-label={t("publication")}
              value={field.state.value}
              onValueChange={(value) => field.handleChange(value as ProductFormValues["status"])}
              className="gap-2"
            >
              {publicationOptions.map((option) => (
                <Label
                  key={option.value}
                  className="flex items-start gap-2 bg-background rounded-lg border p-3 hover:bg-accent/50 has-data-checked:border-primary/48 has-data-checked:bg-background"
                >
                  <Radio value={option.value} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold">{option.label}</p>
                      {option.recommended && (
                        <Badge variant="progress" className="h-5 px-1.5 text-[10px]">
                          {t("recommended")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-muted-foreground mt-1 text-xs">{option.description}</p>
                  </div>
                </Label>
              ))}
            </form.RadioGroup>
          )}
        </form.Field>
      </CardContent>
    </Card>
  );
};
