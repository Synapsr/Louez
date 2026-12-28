"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";
import type { DurationRoundingMode, LateFeeRule, PickupDayUnbilledRule } from "@louez/types";
import {
  getDeliveryAvailability,
  hasPermission,
  shouldApplyPickupDayUnbilled,
  type DeliveryAvailability,
  type MemberRole,
  type Permission,
} from "@louez/utils";

import { setStorefrontSlug } from "@/lib/orpc/client";
import { isDiscountDisplayable } from "@/lib/utils/util.discount-visibility";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";

interface StoreContextValue {
  role?: MemberRole;
  storeId: string;
  currency: string;
  /** ISO-2 country of the store (`settings.country`). */
  country?: string;
  storeSlug: string;
  storeName: string;
  timezone?: string;
  durationRounding?: DurationRoundingMode;
  /** Unbilled evening pickup (`StoreSettings.pickupDayUnbilled`); absent or null: off. */
  pickupDayUnbilled?: PickupDayUnbilledRule | null;
  /** What a late return costs here (`StoreSettings.lateFees`); absent or null: nothing. */
  lateFeeRule?: LateFeeRule | null;
  maxDiscountPercent?: number | null;
  /**
   * Prefix of every storefront link on the current host, computed on the
   * server (`getStorefrontPathPrefix`): "" on the store subdomain, in
   * standalone and preview modes; "/{slug}" on the dashboard host. Undefined
   * outside the storefront (dashboard tree), where links keep the slug.
   */
  basePath?: string;
  /** What every period picker validates against; absent outside the storefront. */
  periodRules?: RentalPeriodRules;
  /** How the store hands rentals over (`getDeliveryAvailability`); absent outside the storefront. */
  deliveryAvailability?: DeliveryAvailability;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);

/** Outside a storefront, nothing says the store delivers. */
const NO_DELIVERY = getDeliveryAvailability(undefined, { latitude: null, longitude: null });

interface StoreProviderProps {
  role?: MemberRole;
  children: ReactNode;
  storeId: string;
  currency: string;
  country?: string;
  storeSlug: string;
  storeName: string;
  timezone?: string;
  durationRounding?: DurationRoundingMode;
  pickupDayUnbilled?: PickupDayUnbilledRule | null;
  lateFeeRule?: LateFeeRule | null;
  maxDiscountPercent?: number | null;
  basePath?: string;
  periodRules?: RentalPeriodRules;
  deliveryAvailability?: DeliveryAvailability;
}

export const StoreProvider = ({
  role,
  children,
  storeId,
  currency,
  country,
  storeSlug,
  storeName,
  timezone,
  durationRounding,
  pickupDayUnbilled,
  lateFeeRule,
  maxDiscountPercent,
  basePath,
  periodRules,
  deliveryAvailability,
}: StoreProviderProps) => {
  // Set the store slug for the ORPC client synchronously during render,
  // so it's available before any child component makes API calls.
  setStorefrontSlug(storeSlug);

  return (
    <StoreContext.Provider
      value={{
        role,
        storeId,
        currency,
        country,
        storeSlug,
        storeName,
        timezone,
        durationRounding,
        pickupDayUnbilled,
        lateFeeRule,
        maxDiscountPercent,
        basePath,
        periodRules,
        deliveryAvailability,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = (): StoreContextValue => {
  const context = useContext(StoreContext);
  if (context === undefined) {
    throw new Error("useStore must be used within a StoreProvider");
  }
  return context;
};

/** Dashboard permissions come from the server-resolved active membership. */
export const useStoreHasPermission = (permission: Permission): boolean => {
  const context = useContext(StoreContext);
  return context?.role ? hasPermission(context.role, permission) : false;
};

// Hook pour obtenir la devise avec fallback
export const useStoreCurrency = (): string => {
  const context = useContext(StoreContext);
  return context?.currency || "EUR";
};

/**
 * The store's country, the default of its phone fields. Safe outside a
 * provider, where it is undefined and callers keep their own default.
 */
export const useStoreCountry = (): string | undefined => {
  const context = useContext(StoreContext);
  return context?.country;
};

export const useStoreTimezone = (): string | undefined => {
  const context = useContext(StoreContext);
  return context?.timezone;
};

export const useStoreDurationRounding = (): DurationRoundingMode | undefined => {
  const context = useContext(StoreContext);
  return context?.durationRounding;
};

/** The store's unbilled evening pickup; null outside a provider or when the store has none. */
export const useStorePickupDayUnbilledRule = (): PickupDayUnbilledRule | null => {
  const context = useContext(StoreContext);
  return context?.pickupDayUnbilled ?? null;
};

/** What a late return costs in this store; null outside a provider or when it costs nothing. */
export const useStoreLateFeeRule = (): LateFeeRule | null => {
  const context = useContext(StoreContext);
  return context?.lateFeeRule ?? null;
};

/**
 * Whether the store's rule leaves the pickup day of this period unbilled, as
 * the checkout decides it: a pickup from the cutoff time, returned a later day.
 */
export const useStorePickupDayUnbilled = (
  start: Date | string | null | undefined,
  end: Date | string | null | undefined,
): boolean => {
  const context = useContext(StoreContext);
  return Boolean(
    start &&
    end &&
    shouldApplyPickupDayUnbilled({
      start,
      end,
      timezone: context?.timezone,
      rule: context?.pickupDayUnbilled,
    }),
  );
};

export const useStoreMaxDiscountPercent = (): number | null | undefined => {
  const context = useContext(StoreContext);
  return context?.maxDiscountPercent;
};

/**
 * How the store hands rentals over (`getDeliveryAvailability`). Safe outside
 * the storefront (dashboard tree, landing demos, tests), where nothing says
 * the store delivers or lets its products set their own mode.
 */
export const useStoreDeliveryAvailability = (): DeliveryAvailability => {
  const context = useContext(StoreContext);
  return context?.deliveryAvailability ?? NO_DELIVERY;
};

/**
 * Server-computed link prefix of the storefront, or undefined when the
 * provider did not receive one (dashboard tree, tests). Safe outside a
 * provider so shared hooks can fall back to the slugged form.
 */
/** The store's period rules; only the storefront tree provides them. */
export const useStorePeriodRules = (): RentalPeriodRules => {
  const { periodRules } = useStore();
  if (!periodRules) {
    throw new Error("useStorePeriodRules must be used within the storefront providers");
  }
  return periodRules;
};

export const useStorefrontBasePath = (): string | undefined => {
  const context = useContext(StoreContext);
  return context?.basePath;
};

/**
 * Predicate for every storefront surface that advertises a markdown: badge,
 * strikethrough, discount row, "you save" line. Bound to the store's cap so
 * callers only pass the percentage they are about to show.
 */
export const useDiscountVisibility = (): ((
  reductionPercent: number | null | undefined,
) => boolean) => {
  const maxDiscountPercent = useStoreMaxDiscountPercent();
  return useCallback(
    (reductionPercent: number | null | undefined) =>
      isDiscountDisplayable(reductionPercent, maxDiscountPercent),
    [maxDiscountPercent],
  );
};
