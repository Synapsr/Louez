import type { ComponentType, ReactNode } from "react";

import type {
  BookingAttributeAxis,
  BusinessHours,
  DeliverySettings,
  PricingKind,
  PricingMode,
  Rate,
  StockKind,
  TulipPublicMode,
  UnitAttributes,
} from "@louez/types";
import type { SeasonalPricingConfig } from "@louez/utils";

import type { DashboardCustomer } from "@/components/dashboard/customer.types";
import type { DashboardCreationSource } from "@/lib/openreplay/events";

export type Customer = DashboardCustomer;

export interface ProductPricingTier {
  id: string;
  minDuration: number | null;
  discountPercent: string | null;
  period?: number | null;
  price?: string | null;
  displayOrder: number | null;
}

export interface SearchableProductUnit {
  id: string;
  identifier: string;
  serialNumber: string | null;
  attributes: UnitAttributes | null;
}

export type ManualReservationUnitAvailability = {
  unitId: string;
  status: "available" | "reserved" | "buffer" | "downtime";
  downtimeReason?: "maintenance" | "repair" | "other";
};

export interface Product {
  id: string;
  name: string;
  description?: string | null;
  price: string;
  priceNegotiable?: boolean;
  deposit: string | null;
  tulipInsurable?: boolean;
  quantity: number;
  stockKind: StockKind;
  pricingKind: PricingKind;
  pricingMode: PricingMode | null;
  basePeriodMinutes?: number | null;
  enforceStrictTiers?: boolean;
  images: string[] | null;
  searchUnits?: SearchableProductUnit[];
  trackUnits: boolean;
  bookingAttributeAxes: BookingAttributeAxis[] | null;
  units: Array<{
    lifecycleStatus: "active" | "retired";
    inDowntimeNow?: boolean;
    attributes: UnitAttributes | null;
  }>;
  pricingTiers: ProductPricingTier[];
  seasonalPricings?: SeasonalPricingConfig[];
}

export interface SelectedProduct {
  lineId: string;
  productId: string;
  quantity: number;
  selectedAttributes?: UnitAttributes;
  selectedUnitId?: string;
  bulkDiscountBaseUnitPrice?: number;
  bulkDiscountPercent?: number;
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

export interface ReservationProductBundle {
  id: string;
  name: string;
  description: string | null;
  items: Array<{
    productId: string;
    productName: string;
    quantity: number;
  }>;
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
  bundles?: ReservationProductBundle[];
  tulipInsuranceMode: TulipPublicMode;
  businessHours?: BusinessHours;
  advanceNoticeMinutes?: number;
  pendingBlocksAvailability?: boolean;
  turnoverBufferMinutes?: number;
  existingReservations?: Array<{
    id: string;
    startDate: Date;
    endDate: Date | null;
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
}

export type StepFieldName = "customerId" | "startDate" | "endDate";

export interface NewReservationFormValues {
  customerId: string;
  startDate: Date | undefined;
  endDate: Date | undefined;
  /** When true, only a start date is required — the return date is unknown. */
  hasNoEndTime: boolean;
  productionStartDate?: Date | undefined;
  productionEndDate?: Date | undefined;
  internalTitle: string;
  bookedByName: string;
  internalNotes: string;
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
  lineOriginalSubtotal: number;
  lineSavings: number;
  reductionPercent: number | null;
  ratePlan: Array<{ rate: Rate; quantity: number }> | null;
  basePeriodMinutes: number | null;
}
