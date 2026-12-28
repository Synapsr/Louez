// Types
export * from "./types";

// Calculation utilities
export {
  calculateDuration,
  calculateDurationMinutes,
  findApplicableTier,
  calculateEffectivePrice,
  calculateRentalPrice,
  calculateFixedPrice,
  calculateRateBasedPrice,
  calculateUnitPrice,
  generatePricingBreakdown,
  getPricingModeLabel,
  validatePricingTiers,
  sortTiersByDuration,
  getAvailableDurations,
  snapToNearestTier,
  getAvailableDurationMinutes,
  snapToNearestRatePeriod,
  isRateBasedProduct,
  normalizeBilledDurationMinutes,
  roundCurrency,
  isFixedPriceProduct,
} from "./calculate";

export {
  type DurationUnit,
  priceDurationToMinutes,
  minutesToPriceDuration,
  tierDisplayMaxUnit,
  pricingModeToMinutes,
  perMinuteCost,
  computeReductionPercent,
} from "./conversions";

// Tax utilities
export {
  type TaxConfig,
  type PriceCalculationResultWithTax,
  type TaxableLine,
  type TaxLineCalculation,
  type VatBreakdownEntry,
  type TaxBreakdownCalculation,
  type CalculateTaxBreakdownInput,
  calculateTaxFromExclusive,
  extractExclusiveFromInclusive,
  extractTaxFromInclusive,
  taxSettingsToConfig,
  getEffectiveTaxRate,
  calculateTaxBreakdown,
  minorUnitsPerUnit,
  roundToMinorUnit,
  applyTaxToCalculation,
  calculateRentalPriceWithTax,
  formatTaxLabel,
} from "./tax";

// The store's calendar: the time zone its days are read in, and its days as counts
export {
  startedDaysBetween,
  storeDayFrom,
  storeDayKey,
  storeDayOf,
  storeDayStart,
  storeInstantAt,
  storeMonthStart,
  storeOffsetAt,
  storeTimezone,
  storeWeekday,
  storeWeekStart,
} from "./store-days";

// Unbilled evening pickup
export {
  type BilledWindow,
  type BilledWindowProduct,
  isMarketplaceBooking,
  isProductEligibleForPickupDayUnbilled,
  shouldApplyPickupDayUnbilled,
  resolveBilledWindow,
  resolveReservationBilledWindow,
  billedWindowMinutes,
  billedWindowDuration,
  billedPeriodCount,
} from "./billed-window";

// Seasonal pricing
export {
  findSeasonalPricingForDate,
  buildRawSegments,
  calculateSeasonalAwarePrice,
} from "./seasonal";

// Formatting utilities
export {
  formatDuration,
  formatPricePerUnit,
  formatTierLabel,
  formatDiscount,
  getPriceDisplayInfo,
  generateDurationPreviews,
  formatPricingSummary,
  getUnitLabel,
  formatSavingsBadge,
  formatTierBadge,
} from "./format";
