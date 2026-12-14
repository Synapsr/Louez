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
} from "@louez/ui";
import {
  RadioCard,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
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
      <CardContent className="flex flex-col gap-l">
        <form.Field name="deliveryMode">
          {(field) => {
            const value: ProductDeliveryMode = field.state.value;
            const { deliveryUnavailable } = resolveProductDeliveryMode(value, storeDelivery);

            return (
              <>
                <RadioCardGroup<ProductDeliveryMode>
                  aria-label={t("title")}
                  value={value}
                  disabled={disabled}
                  onValueChange={(next) => {
                    if (isProductDeliveryMode(next)) field.handleChange(next);
                  }}
                  columns={2}
                  className="gap-m"
                >
                  {PRODUCT_DELIVERY_MODES.map((mode) => {
                    const needsAddress =
                      !storeDelivery.addressDelivery &&
                      (mode === "delivery_only" || mode === "optional");
                    return (
                      <RadioCard key={mode} value={mode}>
                        <RadioCardContent className="gap-xxs">
                          <RadioCardTitle>{t(`options.${OPTION_KEYS[mode]}.label`)}</RadioCardTitle>
                          <RadioCardDescription className="text-body-s">
                            {t(`options.${OPTION_KEYS[mode]}.description`)}
                          </RadioCardDescription>
                          {needsAddress ? (
                            <span className="text-body-s text-muted-foreground">
                              {t("needsAddress")}
                            </span>
                          ) : null}
                        </RadioCardContent>
                      </RadioCard>
                    );
                  })}
                </RadioCardGroup>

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
