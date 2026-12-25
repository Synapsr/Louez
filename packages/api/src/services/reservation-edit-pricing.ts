import type { Transaction } from "@louez/db";
import type { AppliedProductPromotion, StoreSettings } from "@louez/types";

import {
  applyRecordedPromotion,
  editedLineTaxSettings,
  editTaxation,
  type EditedLineTax,
} from "./edit-line-pricing";
import { priceRegularCatalogLine } from "./catalogue-line-pricing";
import { loadPricingCatalog } from "./pricing-catalog";
import { taxDisplayModeOf, type TaxDisplayMode } from "./pricing-facts";
import {
  computeReservationTotals,
  freeDeliverySubtotal,
  getReservationItemTaxFields,
  INSURANCE_TAX_LINE_ID,
  type ReservationItemTaxFields,
  type ReservationTotals,
  type TaxedLine,
} from "./reservation-totals";

/**
 * The totals of a reservation the store edits from the dashboard
 * (`updateReservation`), computed under its locks (docs/domain/reservation-changes.md,
 * slice 10; M1): the tax engine over its lines, its insurance (exempt), its
 * delivery fee and its discount, exactly as the checkout computes them, in
 * the display mode the reservation recorded.
 *
 * A line's amount is the one the edit computed for it before its locks
 * (`priceEditedProductLine`, slice 11): a line the edit does not change keeps
 * its stored price and its recorded rate. A line priced from its product is
 * priced again here, from the catalogue read under the locks: when that no
 * longer gives the same amount to the cent, the product changed while the
 * store was editing, and the edit is refused.
 */

const cents = (value: number) => Math.round(value * 100);

/** A line of the reservation as the edit leaves it. */
export interface EditedLine {
  /** The product it was priced from by today's rules; null for a price typed by hand, a custom line or a product gone. */
  pricedFromProductId: string | null;
  productId: string | null;
  quantity: number;
  /** Its amount, as it will be stored. */
  subtotal: number;
  unitPrice: number;
  /** The exemption it recorded; null when it recorded none. */
  taxExempt: boolean | null;
  /** The tax it is priced with (slice 11): a rate it keeps, or today's settings. */
  tax: EditedLineTax;
  /**
   * The promotion in its amount: the one it recorded, or an added line's.
   * Applied again when it is priced again (slice 11).
   */
  promotion: AppliedProductPromotion | null;
}

export interface EditPricingInput {
  storeId: string;
  /**
   * The store's settings, read once by the caller under its locks: the same
   * ones give the tax, the delivery's rates and the unit the caller writes. A
   * second read could be another commit's.
   */
  settings: StoreSettings | null;
  window: { start: Date; end: Date };
  /**
   * The zone the window's days are counted in: the store's for new dates, the
   * one the reservation was priced in otherwise.
   */
  timezone: string;
  /** Unbilled evening pickup as the edit leaves it: the reservation's, or the store's new choice. */
  pickupDayUnbilled: boolean;
  lines: readonly EditedLine[];
  /** The insurance premium, exempt from tax; 0 for none. */
  insuranceAmount: number;
  discountAmount: number;
  /** The discount is a promo code's (`isPromoCodeDiscount`): a promoted line takes no share of it, as at the booking. */
  isPromoCodeDiscount: boolean;
  totalDeposit: number;
  /**
   * The stored fee, or the fee of the new delivery, from the amount the free
   * delivery compares (`freeDeliverySubtotal`).
   */
  deliveryFee: number | ((rentalSubtotal: number) => number);
  /** The display mode the reservation recorded, null when it recorded none. */
  recordedTaxDisplayMode: TaxDisplayMode | null;
  /** The store's rate the reservation recorded, null when it carried no tax. */
  recordedTaxRate: number | null;
  /** The reservation's currency: the tax and the totals in its minor unit. */
  currency: string;
}

export type EditPricing =
  | { ok: false }
  | {
      ok: true;
      totals: ReservationTotals;
      deliveryFee: number;
      /** What the reservation records: the mode it recorded, or the store's today. */
      taxDisplayMode: TaxDisplayMode;
      /** Each line's tax figures, in the order of `lines`, and the exemption it records. */
      lines: Array<ReservationItemTaxFields & { taxExempt: boolean }>;
      /** The insurance line's tax figures (no rate: it is exempt). */
      insurance: ReservationItemTaxFields;
    };

/**
 * Prices an edit under the locks. Reads the lines' products in `tx`;
 * `{ ok: false }` when a line priced from its product no
 * longer gets the amount the edit computed (the product, its tiers or its
 * seasons changed meanwhile, or it is gone).
 */
export async function priceReservationEdit(
  tx: Transaction,
  input: EditPricingInput,
): Promise<EditPricing> {
  const { settings } = input;
  const catalog = await loadPricingCatalog(tx, {
    storeId: input.storeId,
    productIds: input.lines.flatMap((line) => (line.productId ? [line.productId] : [])),
    timezone: input.timezone,
    durationRounding: settings?.durationRounding,
    includeInactive: true,
  });

  for (const line of input.lines) {
    if (!line.pricedFromProductId) continue;
    const product = catalog.get(line.pricedFromProductId);
    if (!product) return { ok: false };
    const priced = priceRegularCatalogLine(product, {
      productId: product.id,
      quantity: line.quantity,
      startDate: input.window.start.toISOString(),
      endDate: input.window.end.toISOString(),
      pickupDayUnbilled: input.pickupDayUnbilled,
    });
    const subtotal =
      line.promotion === null
        ? priced.subtotal
        : applyRecordedPromotion(priced.subtotal, line.promotion).subtotal;
    if (cents(subtotal) !== cents(line.subtotal)) return { ok: false };
  }

  const taxation = editTaxation({
    storeTax: settings?.tax,
    recordedDisplayMode: input.recordedTaxDisplayMode,
    recordedRate: input.recordedTaxRate,
    lines: input.lines,
  });
  const taxed: TaxedLine[] = input.lines.map((line) => ({
    subtotal: line.subtotal,
    unitPrice: line.unitPrice,
    taxSettings: editedLineTaxSettings(
      line.tax,
      line.productId ? catalog.get(line.productId)?.taxSettings : null,
      taxation,
    ),
    // A line not outside the tax by rule: a product or a custom line.
    taxExempt: line.taxExempt ?? false,
    promotion: input.isPromoCodeDiscount ? line.promotion : null,
  }));
  const deliveryFee =
    typeof input.deliveryFee === "number"
      ? input.deliveryFee
      : input.deliveryFee(freeDeliverySubtotal(taxed));
  const totals = computeReservationTotals({
    lines: taxed,
    insuranceAmount: input.insuranceAmount,
    discountAmount: input.discountAmount,
    deliveryFee,
    totalDeposit: input.totalDeposit,
    taxSettings: taxation.settings,
    currency: input.currency,
  });
  const insuranceTax = totals.taxEnabled
    ? totals.taxByLineId.get(INSURANCE_TAX_LINE_ID)
    : undefined;

  return {
    ok: true,
    totals,
    deliveryFee,
    taxDisplayMode: input.recordedTaxDisplayMode ?? taxDisplayModeOf(taxation.settings),
    lines: taxed.map((line, index) => ({
      ...getReservationItemTaxFields(totals, line, index),
      taxExempt: line.taxExempt ?? false,
    })),
    insurance: {
      taxRate: null,
      taxAmount: insuranceTax?.taxAmount ?? null,
      priceExclTax: insuranceTax?.amountExclTax ?? null,
      totalExclTax: insuranceTax?.amountExclTax ?? null,
    },
  };
}
