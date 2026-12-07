"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { PRODUCT_DELIVERY_MODES, type ProductDeliveryMode } from "@louez/types";
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  Radio,
} from "@louez/ui";
import { TriangleAlertIcon } from "@louez/ui/icons";
import { resolveProductDeliveryMode, type DeliveryAvailability } from "@louez/utils";

import type { ProductFormComponentApi } from "../types";

/** Where the store's address and its place on the map are set: deliveries are measured from it. */
const STORE_ADDRESS_HREF = "/online-store/contact";

const OPTION_KEYS = {
  inherit: "inherit",
  pickup_only: "pickupOnly",
  delivery_only: "deliveryOnly",
  optional: "optional",
} as const satisfies Record<ProductDeliveryMode, string>;

const isProductDeliveryMode = (value: unknown): value is ProductDeliveryMode =>
  PRODUCT_DELIVERY_MODES.some((mode) => mode === value);

interface ProductFormSectionDeliveryProps {
  form: ProductFormComponentApi;
  /**
   * How the store delivers today (`getDeliveryAvailability`): on, and letting
   * products set their own mode, since the form shows this section only then.
   */
  storeDelivery: DeliveryAvailability;
  disabled?: boolean;
}

/**
 * How customers get this product: the store's setting, pickup only, delivery
 * only or their choice. Delivery is on; without the store's address on the
 * map, it cannot be made, which the section says.
 */
export function ProductFormSectionDelivery({
  form,
  storeDelivery,
  disabled,
}: ProductFormSectionDeliveryProps) {
  const t = useTranslations("dashboard.products.form.deliveryMode");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form.Field name="deliveryMode">
          {(field) => {
            const value: ProductDeliveryMode = field.state.value;
            const { deliveryUnavailable } = resolveProductDeliveryMode(value, storeDelivery);

            return (
              <>
                <form.RadioGroup
                  aria-label={t("title")}
                  value={value}
                  disabled={disabled}
                  onValueChange={(next) => {
                    if (isProductDeliveryMode(next)) field.handleChange(next);
                  }}
                  className="gap-2 sm:grid-cols-2"
                >
                  {PRODUCT_DELIVERY_MODES.map((mode) => {
                    const needsAddress =
                      !storeDelivery.addressDelivery &&
                      (mode === "delivery_only" || mode === "optional");
                    return (
                      <Label
                        key={mode}
                        className="flex items-start gap-2 rounded-lg border bg-background p-3 hover:bg-accent/50 has-data-checked:border-primary/48 has-data-checked:bg-background"
                      >
                        <Radio value={mode} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold">
                            {t(`options.${OPTION_KEYS[mode]}.label`)}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {t(`options.${OPTION_KEYS[mode]}.description`)}
                          </p>
                          {needsAddress ? (
                            <p className="mt-1 text-xs text-muted-foreground">
                              {t("needsAddress")}
                            </p>
                          ) : null}
                        </div>
                      </Label>
                    );
                  })}
                </form.RadioGroup>

                {deliveryUnavailable ? (
                  <Alert variant="warning">
                    <TriangleAlertIcon />
                    <AlertDescription>{t("unavailableWarning")}</AlertDescription>
                  </Alert>
                ) : null}
              </>
            );
          }}
        </form.Field>

        {storeDelivery.addressDelivery ? null : (
          <div>
            <Button variant="outline" size="sm" render={<Link href={STORE_ADDRESS_HREF} />}>
              {t("addressLink")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
