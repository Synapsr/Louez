// Class name utility
export { cn } from "./cn";

// Formatting utilities
export {
  formatCurrency,
  type FormatCurrencyOptions,
  formatCurrencyForSms,
  formatNumber,
  formatPercent,
  toDatePickerValue,
  formatRelativeTime,
  calculateDurationDays,
  formatDurationHuman,
  getCurrencySymbol,
  getLogoForLightBackground,
} from "./formatting";

// Pricing utilities
export * from "./pricing";
export * from "./variants";
export * from "./line-attributes";
export * from "./util.variant-identity";
export * from "./availability";
export * from "./stock-capacity";

// Permissions
export { hasPermission, type Permission, type MemberRole } from "./permissions";

// Business hours, rental windows and the reservation rules a booking is checked against
export * from "./business-hours";
export * from "./util.store-instant";
export * from "./closure-periods";
export * from "./rental-duration";
export * from "./advance-notice";
export * from "./reservation-rules";
export { toAbsoluteUrl } from "./url";

// How a store hands its rentals over: delivery, pickup points, delivery-only modes
export * from "./delivery-availability";

// Delivery distances in the store's unit: kilometres or miles
export * from "./distance";

// What a delivery costs: the store's rates, or the amount it set by hand
export * from "./delivery-fee";

// Countries a store can be in, their time zones, its currencies, and store referral codes
export * from "./countries";
export * from "./util.country-timezone";
export * from "./currencies";
export * from "./referral-code";
export * from "./customer-social-links";

// Rich-text HTML (dashboard editor): whether it shows text. Its sanitiser is
// server-only, at `@louez/utils/sanitize-rich-text`.
export { RICH_TEXT_MAX_DEPTH, hasRichTextContent } from "./html/rich-text-content";
export { stripHtml } from "./html/strip-html";

// AI advisor
export { advisorValidationCovers } from "./ai-advisor";

// Reservation billing identity (individual or business, frozen at booking)
export {
  INDIVIDUAL_BILLING,
  billingFromCustomer,
  isBusinessBilling,
  resolveReservationBilling,
  type BillingCustomerLike,
} from "./reservation-billing";

export {
  getReservationInsuranceItems,
  getReservationInsuranceSelection,
  hasReservationInsuranceCoverage,
  isReservationItemInsured,
  isTulipInsuranceCandidateItem,
} from "./util.reservation-insurance";

// A whole amount shared out exactly, and an invoice's lines brought to another total
export { scaleInvoiceLines } from "./util.invoice-lines";
export { shareOut } from "./util.share-out";

// Late fees: the rule a booking keeps, and what its customer still owes for them
export {
  getKeptForDamages,
  getLateFeeBalance,
  getLateFeeTotal,
  getLateFeesKeptFromDeposit,
  getLateFeesReserved,
  lateFeeRuleOfBooking,
  type LateFeeAmountRow,
  type LateFeePaymentRow,
} from "./util.late-fee";

export * from "./pricing/product-promotion";

// Currency code and tax rate as the billing snapshots count them
export {
  beforeTaxRateBps,
  currencyMinorDigits,
  exactMoneyDecimals,
  normalizeCurrency,
  roundDownToMinorUnit,
  THREE_DECIMAL_CURRENCIES,
  ZERO_DECIMAL_CURRENCIES,
} from "./billing-money";

// Payment rows: a Stripe refund told apart from the charge it refunds
export * from "./util.deposit-hold-row";
export * from "./util.payment-movement";
// What a rental costs, what settles it and what is still owed: one reading for every caller
export * from "./util.rental-amount";
export * from "./util.stripe-payment-amount";

// Product photos: their versions (lineage) and the AI photo operations' rules
export * from "./product-images";

// A store location's address on one line, without repeating its postal code or city
export { formatLocationAddress } from "./format-location-address";

// Where each leg of a reservation happens: the store, one of its locations, or an address
export * from "./reservation-legs";

// When a reservation left open is closed as a catch-up, past what the store requires
export * from "./util.reservation-catch-up";
