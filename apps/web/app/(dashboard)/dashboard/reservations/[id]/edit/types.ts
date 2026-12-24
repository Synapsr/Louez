import type { PricingCatalogProduct } from "@louez/api/services/catalogue-line-pricing";
import type { EditedLineTax, StoredProductLine } from "@louez/api/services/edit-line-pricing";
import type { DateChangeRequest } from "@louez/validations";
import type {
  AppliedProductPromotion,
  BookingAttributeAxis,
  DeliverySettings,
  LegMethod,
  PricingBreakdown,
  PricingKind,
  PricingMode,
  ProductTaxSettings,
  ReservationLocationSnapshot,
  ProductSnapshot,
  StoreSettings,
  ProductDeliveryMode,
  StockKind,
  TulipPublicMode,
} from "@louez/types";
import type { SeasonalPricingConfig } from "@louez/utils";

import type { DashboardCustomer } from "@/components/dashboard/customer.types";

export interface PricingTier {
  id: string;
  minDuration: number;
  discountPercent: number;
  period?: number | null;
  price?: number | null;
  displayOrder?: number;
}

export interface Product {
  id: string;
  name: string;
  price: string;
  deposit: string;
  images?: string[];
  tulipInsurable?: boolean;
  quantity: number;
  stockKind: StockKind;
  deliveryMode: ProductDeliveryMode;
  pricingKind: PricingKind;
  pricingMode: string | null;
  basePeriodMinutes?: number | null;
  enforceStrictTiers?: boolean;
  taxSettings?: ProductTaxSettings | null;
  pricingTiers: PricingTier[];
  seasonalPricings?: SeasonalPricingConfig[];
  bookingAttributeAxes?: BookingAttributeAxis[] | null;
  /** The product as the server's catalogue holds it: a line the edit adds is priced from it, as the server prices it. */
  catalogue: PricingCatalogProduct;
}

export interface ReservationItem {
  id: string;
  productId: string | null;
  quantity: number;
  consumedQuantity: number;
  unitPrice: string;
  depositPerUnit: string;
  totalPrice: string;
  taxRate: string | null;
  isCustomItem: boolean;
  /** Outside the tax by rule, as only the insurance's line is; null when it did not record it. */
  taxExempt?: boolean | null;
  pricingBreakdown: PricingBreakdown | null;
  /** Covered by the Tulip contract; null for a line saved before the choice was recorded. */
  tulipInsured?: boolean | null;
  productSnapshot: ProductSnapshot;
  product: Product | null;
}

export interface ExistingReservation {
  id: string;
  startDate: Date;
  endDate: Date;
  status: string;
  items: {
    productId: string | null;
    quantity: number;
    consumedQuantity: number;
    stockKind: StockKind;
  }[];
}

export interface ReservationDelivery {
  outboundMethod: LegMethod;
  returnMethod: LegMethod;
  pickupLocationId: string | null;
  returnLocationId: string | null;
  pickupLocationSnapshot: ReservationLocationSnapshot | null;
  returnLocationSnapshot: ReservationLocationSnapshot | null;
  deliveryAddress: string | null;
  deliveryCity: string | null;
  deliveryPostalCode: string | null;
  deliveryCountry: string | null;
  deliveryLatitude: string | null;
  deliveryLongitude: string | null;
  deliveryDistanceKm: string | null;
  deliveryFee: string | null;
  /** The store set the fee by hand. */
  deliveryFeeManual: boolean;
  returnAddress: string | null;
  returnCity: string | null;
  returnPostalCode: string | null;
  returnCountry: string | null;
  returnLatitude: string | null;
  returnLongitude: string | null;
  returnDistanceKm: string | null;
}

export interface Reservation {
  id: string;
  number: string;
  status: string;
  startDate: Date;
  endDate: Date;
  /** The pickup day is not billed: frozen at creation, changed only by the store's edit. */
  pickupDayUnbilled: boolean;
  /** The time zone its price counts its days in, kept until its dates change. */
  pricingTimezone: string;
  /** Made by the marketplace or through its link (`isMarketplaceBooking`): its pickup day is always billed. */
  marketplaceBooking: boolean;
  subtotalAmount: string;
  depositAmount: string;
  totalAmount: string;
  /** What settles the rental now (`getRentalPaid`), in the reservation's currency. */
  rentalPaid: number;
  deliveryFee: string | null;
  discountAmount: string | null;
  /** The discount is a promo code's: a promoted line takes no share of it. */
  isPromoCodeDiscount: boolean;
  taxDisplayMode?: "inclusive" | "exclusive" | null;
  /** The store's rate it was totalled with; null when it carried no tax. */
  taxRate: string | null;
  /** The reservation as the form loaded it: sent back, the edit applies to it or is refused. */
  editToken: string;
  tulipInsuranceOptIn: boolean | null;
  tulipInsuranceAmount: string | null;
  delivery: ReservationDelivery;
  items: ReservationItem[];
  customer: DashboardCustomer;
}

export interface EditableItem {
  id: string;
  productId: string | null;
  quantity: number;
  consumedQuantity: number;
  unitPrice: number;
  depositPerUnit: number;
  isManualPrice: boolean;
  pricingMode: PricingMode;
  /**
   * One fixed amount or an amount per period: the product's kind, or the one
   * the line recorded once its product is gone (`linePricingKind`).
   */
  pricingKind: PricingKind;
  basePeriodMinutes?: number | null;
  enforceStrictTiers?: boolean;
  productSnapshot: ProductSnapshot;
  product: Product | null;
  /**
   * The line as stored, when it is priced from its product: what the edit
   * keeps or prices again from (slice 11). Null for a new line or a price
   * typed by hand.
   */
  stored: StoredProductLine | null;
}

export interface AvailabilityWarning {
  productId: string;
  productName: string;
  requestedQuantity: number;
  availableQuantity: number;
  turnoverBufferMinutes?: number;
}

export interface StoreDeliveryInfo {
  settings: DeliverySettings;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  locations: ReservationLocationOption[];
}

export interface ReservationLocationOption {
  id: string | null;
  name: string;
  address: string | null;
  city: string | null;
  postalCode: string | null;
  country: string | null;
}

export interface EditReservationFormProps {
  dateChangeRequest: DateChangeRequest | null;
  reservation: Reservation;
  availableProducts: Product[];
  existingReservations: ExistingReservation[];
  currency: string;
  tulipInsuranceMode: TulipPublicMode;
  storeSettings: StoreSettings | null;
  storeDelivery: StoreDeliveryInfo | null;
  /** The server's instant when it read the reservation: a line the edit adds takes the promotion in force at it. */
  pricedAt: Date;
  /**
   * Development only (components/dev/new-reservation-scenarios.ts): the
   * Tulip quote simulated for a store not connected to Tulip.
   */
  devTulipQuote?: (items: Array<{ productId: string; quantity: number }>) => {
    inclusionEnabled: boolean;
    amount: number;
  };
}

/** The pricing discount a line gets, said on it as `-20%` or `-20% (7+ days)`. */
export interface TierDiscount {
  /** The discount, in whole percent. */
  percent: number;
  /** The tier a tier-based product reached; null for a rate or a discount without a tier. */
  threshold: { minDuration: number; pricingMode: PricingMode } | null;
}

export interface CalculatedEditableItem extends EditableItem {
  totalPrice: number;
  duration: number;
  /** Duration expressed in `displayPricingMode` units, for labels only. */
  displayDuration: number;
  effectiveUnitPrice: number;
  displayPricingMode: PricingMode;
  tierDiscount: TierDiscount | null;
  discount: number;
  originalSubtotal: number;
  savings: number;
  discountPercent: number | null;
  /** The tax it is priced with (slice 11): a rate it keeps, or today's settings. */
  tax: EditedLineTax;
  /** The promotion in its price: the line takes no share of a promo code's discount. */
  promotion: AppliedProductPromotion | null;
}

export interface ReservationCalculations {
  items: CalculatedEditableItem[];
  /** The lines alone: the summary's « Sous-total », the insurance on a row of its own. */
  linesSubtotal: number;
  deposit: number;
  totalSavings: number;
}
