import type { ProductPromotion } from "@louez/types";
import type { ComponentType, ReactNode } from "react";

import type { FormRadioGroupProps } from "@/components/form/form-radio-group";
import type { StockKindChangeBlocker } from "@louez/db";
import type {
  PricingKind,
  PricingMode,
  ProductDeliveryMode,
  ProductImageHistory,
  ProductTaxSettings,
  StockKind,
  TaxSettings,
} from "@louez/types";
import type { DeliveryAvailability, DurationUnit } from "@louez/utils";
import type { ProductAccessoryLinkInput, ProductInput } from "@louez/validations";

import type { orpcClient } from "@/lib/orpc/client";

import type { ProductFormFieldPlace } from "./utils/util.product-form-field-section";

export interface Category {
  id: string;
  name: string;
}

export const PRODUCT_STATUS_FILTERS = ["all", "active", "draft", "archived"] as const;

export type ProductStatusFilter = (typeof PRODUCT_STATUS_FILTERS)[number];

/** A row of the products list, as returned by `dashboard.products.list`. */
export interface ProductListItem {
  id: string;
  name: string;
  images: string[] | null;
  price: string;
  deposit: string | null;
  quantity: number;
  /** A product tracking units: those no downtime holds now; null or left out otherwise. */
  unitsInService?: number | null;
  stockKind: StockKind;
  status: "draft" | "active" | "archived" | null;
  category: {
    id: string;
    name: string;
  } | null;
  /** The other categories, in the product's order (the main one left out). */
  otherCategories?: Category[];
}

export interface ProductCounts {
  all: number;
  active: number;
  draft: number;
  archived: number;
}

/** A page of the products list, as `dashboard.products.list` returns it. */
export type ProductsList = Awaited<ReturnType<typeof orpcClient.dashboard.products.list>>;

export interface SeasonalPricingData {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  price: string;
  tiers: Array<{
    id: string;
    period: number | null;
    price: string | null;
    minDuration: number | null;
    discountPercent: string | null;
    displayOrder: number | null;
  }>;
}

export interface PricingTierData {
  id: string;
  minDuration?: number | null;
  discountPercent?: string | null;
  price?: string | null;
  period?: number | null;
  displayOrder: number | null;
}

export interface PriceDurationValue {
  price: string;
  duration: number;
  unit: DurationUnit;
}

export interface RateTierInput {
  id?: string;
  price: string;
  duration: number;
  unit: DurationUnit;
  // UI-only derived value, not persisted in DB.
  discountPercent?: number;
}

export interface ProductUnitData {
  id: string;
  identifier: string;
  attributes?: Record<string, string> | null;
  hasActiveAssignment?: boolean;
}

export interface BookingAttributeAxisData {
  key: string;
  label: string;
  position: number;
}

export interface Product {
  id: string;
  name: string;
  description: string | null;
  aiContext?: string | null;
  categoryId: string | null;
  categoryIds?: string[];
  price: string;
  deposit: string | null;
  pricingKind?: PricingKind | null;
  stockKind?: StockKind | null;
  deliveryMode?: ProductDeliveryMode | null;
  pricingMode?: PricingMode | null;
  basePeriodMinutes?: number | null;
  pricingTiers?: PricingTierData[];
  quantity: number;
  status: "draft" | "active" | "archived" | null;
  images: string[] | null;
  imageHistory?: ProductImageHistory[] | null;
  videoUrl: string | null;
  taxSettings?: ProductTaxSettings | null;
  promotion?: ProductPromotion | null;
  enforceStrictTiers?: boolean;
  accessories?: ProductAccessoryLinkInput[];
  trackUnits?: boolean;
  units?: ProductUnitData[];
  bookingAttributeAxes?: BookingAttributeAxisData[] | null;
}

export interface AvailableAccessory {
  id: string;
  name: string;
  price: string;
  images: string[] | null;
}

export interface ProductFormProps {
  product?: Product;
  stockKindChangeBlockers?: StockKindChangeBlocker[];
  categories: Category[];
  currency?: string;
  storeTaxSettings?: TaxSettings;
  storeTimezone?: string;
  /** The store's colour and mode, for the catalog card preview. */
  storeTheme?: { mode: "light" | "dark"; primaryColor: string } | null;
  availableAccessories?: AvailableAccessory[];
  showAiContext?: boolean;
  imageEnhanceEnabled?: boolean;
  imageBackgroundRemovalEnabled?: boolean;
  /** The member may delete what the form deletes (seasonal prices). */
  canDelete?: boolean;
  /**
   * A saved product, on its page: only this card of the form shows (the
   * others stay mounted, hidden, so unsaved changes survive a tab switch),
   * and saving stays on the page. `null` hides every card (the page shows
   * something else).
   */
  visibleSection?: ProductFormSectionKey | null;
  /**
   * In place, for a product tracking units: the stock card opens in this
   * dialog (« Gérer le stock ») over the inventory, with its own Annuler /
   * Enregistrer, instead of taking the Stock tab.
   */
  stockDialog?: { open: boolean; onOpenChange: (open: boolean) => void };
  /**
   * In place: a save refused by validation opens the tab holding the first
   * faulty field (`delivery`: the delivery mode under Stock), so the field
   * it brings into view is on screen.
   */
  onRevealField?: (place: ProductFormFieldPlace) => void;
  /** The store has no active product yet: its creation offers the test reservation. */
  isFirstProduct?: boolean;
  /**
   * How the store delivers today (`getDeliveryAvailability`): the product's
   * delivery mode is shown only while the store lets products set their own.
   */
  storeDelivery: DeliveryAvailability;
  /** A new product's page title and line: the form adds « Modèles » beside them. */
  pageHeader?: { title: string; description: string };
}

export type ProductFormSectionKey = "product" | "pricing" | "stock" | "accessories";

export type { ProductFormFieldPlace };

export type ProductFormValues = Omit<ProductInput, "taxSettings"> & {
  taxSettings: ProductTaxSettings;
};

export interface ProductFormComponentApi {
  AppField: ComponentType<{
    name: any;
    children: (field: any) => ReactNode;
  }>;
  Field: ComponentType<{
    name: any;
    children: (field: any) => ReactNode;
  }>;
  RadioGroup: ComponentType<FormRadioGroupProps>;
  setFieldMeta: (name: any, updater: any) => void;
  setFieldValue: (name: any, value: any) => void;
}
