import { Card } from "@louez/ui";
import type { StockKind } from "@louez/types";

import type { Product as CalendarProduct } from "@/app/(dashboard)/dashboard/reservations/calendar/types";
import type { Reservation } from "@/app/(dashboard)/dashboard/reservations/reservations-types";

import { ProductReservationsSectionBody } from "./product-reservations-section-body";

interface ProductReservationsSectionProps {
  reservationsPage: { items: Reservation[]; total: number };
  currency: string;
  timezone?: string;
  productId: string;
  trackUnits: boolean;
  stockKind: StockKind;
  /** Active tracked units (empty for simple-quantity products) */
  units: { id: string; identifier: string }[];
  /** Stock quantity for simple-quantity products */
  quantity: number;
  /** Drag-to-create on the timeline; off for an archived product. */
  canCreate?: boolean;
  /** For the Calendrier view: the store, and this product as it reads it. */
  storeId?: string;
  calendarProduct?: CalendarProduct;
}

export function ProductReservationsSection({
  reservationsPage,
  currency,
  timezone,
  productId,
  trackUnits,
  stockKind,
  units,
  quantity,
  canCreate,
  storeId,
  calendarProduct,
}: ProductReservationsSectionProps) {
  return (
    <Card>
      <ProductReservationsSectionBody
        reservationsPage={reservationsPage}
        currency={currency}
        timezone={timezone}
        productId={productId}
        trackUnits={trackUnits}
        stockKind={stockKind}
        units={units}
        quantity={quantity}
        canCreate={canCreate}
        storeId={storeId}
        calendarProduct={calendarProduct}
      />
    </Card>
  );
}
