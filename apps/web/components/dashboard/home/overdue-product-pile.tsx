"use client";

import { ProductPile } from "./product-pile";

import type { OverdueHomeReservation } from "./home-types";

interface OverdueProductPileProps {
  rows: OverdueHomeReservation[];
}

/** The gear behind what is left to settle, piled as on the reservations list. */
export const OverdueProductPile = ({ rows }: OverdueProductPileProps) => (
  <ProductPile
    products={rows.flatMap((row) =>
      row.items.flatMap((item) =>
        item.product ? [{ key: item.product.name, src: item.product.images?.[0] }] : [],
      ),
    )}
  />
);
