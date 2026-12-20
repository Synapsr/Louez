"use client";

import { type ReactNode, useState } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import {
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { PlusIcon, PuzzleIcon } from "@louez/ui/icons";

import {
  AccessoriesAddButton,
  AccessoriesSelector,
} from "@/components/dashboard/accessories-selector";
import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";
import { getFieldError } from "@/hooks/form/form-context";

import type { ProductAccessoryLinkInput } from "@louez/validations";

import type { AvailableAccessory, ProductFormComponentApi } from "../types";
import { ProductFormCardNumber } from "./product-form-card-number";

interface ProductFormSectionAccessoriesProps {
  form: ProductFormComponentApi;
  availableAccessories: AvailableAccessory[];
  currency: string;
  disabled?: boolean;
  /**
   * The section is a tab of its own (the product page): with no accessory,
   * a centred empty state whose sentence is the section's description, so the
   * description above it is left out.
   */
  asTab?: boolean;
  /**
   * Inside a new product's folded « Accessoires » section: no card nor title
   * (the section's names it), the sentence and the list alone.
   */
  bare?: boolean;
}

export function ProductFormSectionAccessories({
  form,
  availableAccessories,
  currency,
  disabled,
  asTab = false,
  bare = false,
}: ProductFormSectionAccessoriesProps) {
  const t = useTranslations("dashboard.products.form");
  const tProducts = useTranslations("dashboard.products");
  const [pickerOpen, setPickerOpen] = useState(false);

  const header = (showDescription: boolean, action?: ReactNode) => (
    <CardHeader>
      <CardTitle className="flex items-center gap-m">
        <ProductFormCardNumber value={4} />
        {t("accessories")}
      </CardTitle>
      {/* What they are and when the customer sees them, in one sentence. */}
      {showDescription ? <CardDescription>{t("accessoriesDescription")}</CardDescription> : null}
      {action ? <CardAction>{action}</CardAction> : null}
    </CardHeader>
  );

  if (availableAccessories.length === 0) {
    if (bare) {
      return (
        <div className="space-y-xxs">
          <p className="text-body-m font-medium">{t("noAccessoriesAvailable")}</p>
          <p className="text-muted-foreground text-body-m">{t("noAccessoriesHint")}</p>
        </div>
      );
    }
    return (
      <Card>
        {header(!asTab)}
        <CardContent>
          {asTab ? (
            <HomeEmptyState
              illustration="accessories"
              title={t("noAccessoriesAvailable")}
              description={t("noAccessoriesHint")}
              action={
                disabled ? undefined : (
                  <Button variant="outline" render={<Link href="/dashboard/products/new" />}>
                    <PlusIcon data-slot="icon" />
                    {tProducts("addProduct")}
                  </Button>
                )
              }
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-[calc(var(--space-xxl)*4/3)] text-center">
              <div className="bg-muted mb-l corner-full p-l">
                <PuzzleIcon className="text-muted-foreground h-6 w-6" />
              </div>
              <p className="text-body-m font-medium">{t("noAccessoriesAvailable")}</p>
              <p className="text-muted-foreground mt-xs max-w-[260px] text-body-m">
                {t("noAccessoriesHint")}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <form.Field name="accessories">
      {(field) => {
        const links: ProductAccessoryLinkInput[] = field.state.value || [];
        // Links to products no longer offered are not shown: count those listed.
        const shownCount = links.filter((link) =>
          availableAccessories.some((product) => product.id === link.accessoryId),
        ).length;
        // Once the list has a line, the way to add another sits top right of
        // the section's title; empty, the empty state carries its own.
        const addButton =
          shownCount > 0 ? (
            <AccessoriesAddButton onClick={() => setPickerOpen(true)} disabled={disabled} />
          ) : null;

        const content = (
          <>
            <AccessoriesSelector
              availableProducts={availableAccessories}
              value={links}
              onChange={field.handleChange}
              currency={currency}
              disabled={disabled}
              emptyPresentation={asTab ? "page" : "line"}
              pickerOpen={pickerOpen}
              onPickerOpenChange={setPickerOpen}
              // On the product page each accessory opens its own page.
              getProductHref={asTab ? (id) => `/dashboard/products/${id}` : undefined}
            />
            {field.state.meta.errors.length > 0 && (
              <FieldError className="font-medium">
                {getFieldError(field.state.meta.errors[0])}
              </FieldError>
            )}
          </>
        );

        if (bare) {
          return (
            <div className="space-y-l">
              <div className="flex flex-wrap items-center justify-between gap-m">
                <p className="text-muted-foreground min-w-0 flex-1 text-body-m">
                  {t("accessoriesDescription")}
                </p>
                {addButton}
              </div>
              {content}
            </div>
          );
        }

        return (
          <Card>
            {/* As a tab, the card's title is hidden: the button goes in the
                small heading below instead of the card's action slot. */}
            {header(!asTab, asTab ? null : addButton)}
            <CardContent className={asTab ? "space-y-xl" : undefined}>
              {/* As a tab, the card's own title is hidden (it repeats the
                  tab's name): a small heading as the other tabs' sections
                  (« Photos 3/5 »), with how many are offered, then the
                  sentence under it. */}
              {asTab && shownCount > 0 ? (
                <div className="space-y-xs">
                  <div className="flex items-center gap-m">
                    <h3 className="text-body-l sm:text-body-m font-medium">{t("accessories")}</h3>
                    <span className="text-muted-foreground text-body-s tabular-nums">
                      {shownCount}
                    </span>
                    <div className="ms-auto">{addButton}</div>
                  </div>
                  <p className="text-muted-foreground text-body-m">{t("accessoriesDescription")}</p>
                </div>
              ) : null}
              {content}
            </CardContent>
          </Card>
        );
      }}
    </form.Field>
  );
}
