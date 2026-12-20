import { MapPin, Truck, CircleCheck, Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import type { ProductDeliveryMode } from "@louez/types";
import { getDeliveryAvailability, resolveProductDeliveryMode } from "@louez/utils";

import { CancellationPolicyNotice } from "@/components/storefront/ui/cancellation-policy-notice";
import type { ProductPageStore } from "@/lib/storefront/product-page.loader";
import { resolveFreeCancellationWindow } from "@/lib/utils/util.cancellation-policy";

interface ProductRentalInformationProps {
  store: ProductPageStore;
  deliveryMode: ProductDeliveryMode;
}

/** How this product is handed over, as checkout will offer it, and how a booking is confirmed. */
export const ProductRentalInformation = ({
  store,
  deliveryMode,
}: ProductRentalInformationProps) => {
  const t = useTranslations("storefront.product.rentalInformation");
  const delivery = store.settings.delivery;
  const availability = getDeliveryAvailability(delivery, store);
  const { mode } = resolveProductDeliveryMode(deliveryMode, availability);
  const allowsPickup = mode !== "delivery_only";
  const allowsDelivery = mode !== "pickup_only" && availability.addressDelivery;
  const deliveryLabel = availability.deliveryIncluded
    ? "included"
    : mode === "delivery_only"
      ? "required"
      : "optional";
  const ConfirmationIcon = store.reservationMode === "payment" ? CircleCheck : Clock;
  const hasCancellationNotice =
    resolveFreeCancellationWindow(store.settings.cancellationPolicy) !== null ||
    Boolean(
      store.settings.cancellationPolicy?.enabled &&
      store.settings.cancellationPolicy.customNote?.trim(),
    );

  return (
    <ul className="flex flex-col gap-l px-xs text-body-m text-muted-foreground">
      {allowsPickup ? (
        <li className="flex items-start gap-l">
          <MapPin aria-hidden className="mt-xxs size-4 shrink-0" />
          <div>
            <p className="font-medium text-foreground">{t("pickup")}</p>
            <p>{store.address || store.name}</p>
            {availability.multiLocation ? <p className="text-body-s">{t("locations")}</p> : null}
          </div>
        </li>
      ) : null}
      {allowsDelivery ? (
        <li className="flex items-start gap-l">
          <Truck aria-hidden className="mt-xxs size-4 shrink-0" />
          <div>
            <p className="font-medium text-foreground">{t(deliveryLabel)}</p>
            <p className="text-body-s">{t("deliveryDetails")}</p>
          </div>
        </li>
      ) : null}
      <li className="flex items-start gap-l">
        <ConfirmationIcon aria-hidden className="mt-xxs size-4 shrink-0" />
        <p>{t(store.reservationMode)}</p>
      </li>
      {hasCancellationNotice ? (
        <li>
          <CancellationPolicyNotice policy={store.settings.cancellationPolicy} variant="row" />
        </li>
      ) : null}
    </ul>
  );
};
