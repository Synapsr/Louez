import { MapPin, Truck, CircleCheck, Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import type { ProductPageStore } from "@/lib/storefront/product-page.loader";

interface ProductRentalInformationProps {
  store: ProductPageStore;
}

export const ProductRentalInformation = ({ store }: ProductRentalInformationProps) => {
  const t = useTranslations("storefront.product.rentalInformation");
  const delivery = store.settings.delivery;
  const allowsPickup = !delivery?.enabled || delivery.mode === "optional";
  const ConfirmationIcon = store.reservationMode === "payment" ? CircleCheck : Clock;

  return (
    <ul className="flex flex-col gap-l px-xs text-body-m text-muted-foreground">
      {allowsPickup ? (
        <li className="flex items-start gap-l">
          <MapPin aria-hidden className="mt-xxs size-4 shrink-0" />
          <div>
            <p className="font-medium text-foreground">{t("pickup")}</p>
            <p>{store.address || store.name}</p>
            {delivery?.multiLocationEnabled ? (
              <p className="text-body-s">{t("locations")}</p>
            ) : null}
          </div>
        </li>
      ) : null}
      {delivery?.enabled ? (
        <li className="flex items-start gap-l">
          <Truck aria-hidden className="mt-xxs size-4 shrink-0" />
          <div>
            <p className="font-medium text-foreground">{t(delivery.mode)}</p>
            <p className="text-body-s">{t("deliveryDetails")}</p>
          </div>
        </li>
      ) : null}
      <li className="flex items-start gap-l">
        <ConfirmationIcon aria-hidden className="mt-xxs size-4 shrink-0" />
        <p>{t(store.reservationMode)}</p>
      </li>
    </ul>
  );
};
