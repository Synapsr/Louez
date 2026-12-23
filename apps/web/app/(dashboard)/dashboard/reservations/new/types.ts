import type { ComponentType, ReactNode } from "react";

import type {
  BookingAttributeAxis,
  BusinessHours,
  DeliverySettings,
  PickupDayUnbilledRule,
  PricingKind,
  PricingMode,
  ProductDeliveryMode,
  ProductPromotion,
  ProductTaxSettings,
  Rate,
  StockKind,
  TaxSettings,
  TulipPublicMode,
  UnitAttributes,
} from "@louez/types";
import type { SeasonalPricingConfig } from "@louez/utils";

import type { DashboardCustomer } from "@/components/dashboard/customer.types";
import type { DashboardCreationSource } from "@/lib/openreplay/events";

/** The picker's customer, with the note shown under it once chosen. */
export type Customer = DashboardCustomer & { notes?: string | null };

export interface ProductPricingTier {
  id: string;
  minDuration: number | null;
  discountPercent: string | null;
  period?: number | null;
  price?: string | null;
  displayOrder: number | null;
}

export interface Product {
  id: string;
  name: string;
  description?: string | null;
  price: string;
  deposit: string | null;
  tulipInsurable?: boolean;
  quantity: number;
  stockKind: StockKind;
  deliveryMode: ProductDeliveryMode;
  pricingKind: PricingKind;
  pricingMode: PricingMode | null;
  basePeriodMinutes?: number | null;
  enforceStrictTiers?: boolean;
  images: string[] | null;
  trackUnits: boolean;
  bookingAttributeAxes: BookingAttributeAxis[] | null;
  units: Array<{
    lifecycleStatus: "active" | "retired";
    inDowntimeNow?: boolean;
    attributes: UnitAttributes | null;
  }>;
  pricingTiers: ProductPricingTier[];
  seasonalPricings?: SeasonalPricingConfig[];
  /** The product's own rate, or null for the store's: the summary totals with the tax engine. */
  taxSettings?: ProductTaxSettings | null;
  /** Its promotion: a line priced from the catalogue applies it while it is in force, as the checkout does. */
  promotion?: ProductPromotion | null;
}

export interface SelectedProduct {
  lineId: string;
  productId: string;
  quantity: number;
  selectedAttributes?: UnitAttributes;
  priceOverride?: {
    unitPrice: number;
  };
}

export interface CustomItem {
  id: string;
  name: string;
  description: string;
  unitPrice: number;
  deposit: number;
  quantity: number;
  pricingMode: PricingMode;
  /** Per period of `pricingMode`, or one amount per unit whatever the length ("fixed"). */
  pricingKind: PricingKind;
  basePeriodMinutes: number;
}

export interface DetailedDuration {
  days: number;
  hours: number;
  minutes: number;
  totalHours: number;
  totalMinutes: number;
}

export interface PeriodWarning {
  type: "advance_notice" | "day_closed" | "outside_hours" | "closure_period";
  field: "start" | "end" | "both";
  message: string;
  details?: string;
}

export interface AvailabilityWarning {
  productId: string;
  productName: string;
  requestedQuantity: number;
  availableQuantity: number;
  conflictingReservations?: number;
  turnoverBufferMinutes?: number;
}

export type { LegMethod } from "@louez/types";

export interface DeliveryAddress {
  address: string;
  city: string;
  postalCode: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
}

export interface ReservationLocationOption {
  id: string | null;
  name: string;
  address: string | null;
  city: string | null;
  postalCode: string | null;
  country: string | null;
}

export interface DeliveryLegState {
  method: import("@louez/types").LegMethod;
  locationId: string | null;
  address: DeliveryAddress;
  distance: number | null;
  fee: number;
  error: string | null;
}

export interface NewReservationFormProps {
  openReplaySource: DashboardCreationSource;
  customers: Customer[];
  products: Product[];
  tulipInsuranceMode: TulipPublicMode;
  /**
   * Development only (components/dev/new-reservation-scenarios.ts): a
   * simulated Tulip quote in place of the server's, for a store not
   * connected to Tulip. Never passed in production.
   */
  devTulipQuote?: (items: Array<{ productId: string; quantity: number }>) => {
    amount: number;
    inclusionEnabled: boolean;
  };
  businessHours?: BusinessHours;
  advanceNoticeMinutes?: number;
  pendingBlocksAvailability?: boolean;
  turnoverBufferMinutes?: number;
  existingReservations?: Array<{
    id: string;
    startDate: Date;
    endDate: Date;
    status: string;
    items: Array<{
      productId: string | null;
      quantity: number;
      consumedQuantity: number;
      stockKind: StockKind;
      combinationKey: string | null;
    }>;
  }>;
  deliverySettings?: DeliverySettings;
  storeLatitude?: number | null;
  storeLongitude?: number | null;
  storeAddress?: string | null;
  storeLocations: ReservationLocationOption[];
  /** The store's tax settings and the currency the reservation is written in, as the server totals it. */
  taxSettings?: TaxSettings;
  currency?: string;
  /**
   * The server's instant when it loaded the page: a promotion is in force at
   * it, never at the browser's clock. A creation the server refuses as
   * changed meanwhile reloads the page, and with it this instant.
   */
  pricedAt: Date;
  /** The store's unbilled evening pickup: the default of a reservation's choice. */
  pickupDayUnbilledRule?: PickupDayUnbilledRule | null;
}

export type StepFieldName = "customerId" | "startDate" | "endDate";

export interface NewReservationFormValues {
  customerId: string;
  startDate: Date | undefined;
  endDate: Date | undefined;
  internalNotes: string;
  /** Whether the pickup day is billed, as set by hand; null: the store's rule decides. */
  pickupDayUnbilled: boolean | null;
}

export type ReservationStepId = "customer" | "period" | "products" | "delivery" | "confirm";

export interface NewReservationFormComponentApi {
  AppField: ComponentType<{
    name: keyof NewReservationFormValues;
    children: (field: any) => ReactNode;
  }>;
  Field: ComponentType<{
    name: keyof NewReservationFormValues;
    children: (field: any) => ReactNode;
  }>;
}

export interface ProductPricingDetails {
  productPricingMode: PricingMode;
  productDuration: number;
  basePrice: number;
  calculatedPrice: number;
  effectivePrice: number;
  hasPriceOverride: boolean;
  hasDiscount: boolean;
  applicableTierDiscountPercent: number | null;
  hasTieredPricing: boolean;
  isRateBased: boolean;
  lineSubtotal: number;
  /** The line's price for one unit over the whole rental, as the server gives it to the tax engine. */
  lineUnitPrice: number;
  lineOriginalSubtotal: number;
  lineSavings: number;
  reductionPercent: number | null;
  ratePlan: Array<{ rate: Rate; quantity: number }> | null;
  basePeriodMinutes: number | null;
}
