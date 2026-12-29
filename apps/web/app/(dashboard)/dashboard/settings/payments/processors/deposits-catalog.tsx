"use client";

import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";

import { CATALOG_GRID_CLASS } from "@/components/dashboard/catalog-tile";

import { ProcessorTile } from "../processor-tile";
import { depositProcessors } from "../util.payment-processors";

interface DepositsCatalogProps {
  view: PaymentProcessorsView;
}

/** What may take the store's deposits apart from its payments. */
export const DepositsCatalog = ({ view }: DepositsCatalogProps) => (
  <div className="@container/catalog min-w-0">
    <div className={CATALOG_GRID_CLASS}>
      {depositProcessors(view).map((processor) => (
        <ProcessorTile
          key={processor.key}
          processor={processor}
          inUse={processor.key === view.chosenForDeposits}
          use="deposits"
          showStage
        />
      ))}
    </div>
  </div>
);
