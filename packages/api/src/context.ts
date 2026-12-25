import type { StoreSettings } from "@louez/types";
import type { ReservationLegFields } from "@louez/utils";

import type { Transport } from "./platform/actor";
import type { ErrorScope } from "./platform/error-reporting";
import type { OperationReceipt } from "./platform/operations";
import type { ApiPorts } from "./platform/ports";
import type { AvailabilityMemo } from "./services/availability";
import type { CapacityShortfall } from "./contracts/reservations";

/**
 * Store-configured overrides of an email's wording ({name}/{number}
 * placeholders). Structural subset of `EmailCustomContent` in @louez/types.
 */
type EmailContentOverride = {
  subject?: string;
  greeting?: string;
  message?: string;
  signature?: string;
};

/**
 * Minimal Session type matching next-auth Session
 * Defined locally to avoid dependency on next-auth in this package
 */
export interface Session {
  user?: {
    id?: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
  };
  expires: string;
  /** The session row's id, when the caller is a signed-in session (`@louez/auth` `auth()`). */
  sessionId?: string;
}

/**
 * Store data with role information
 * Matches StoreWithFullData from apps/web/lib/store-context.ts
 */
export type MemberRole = "owner" | "member" | "platform_admin";

/**
 * Base store data (without member role)
 */
export type BaseStoreData = {
  id: string;
  userId: string;
  name: string;
  slug: string;
  description: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  logoUrl: string | null;
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean | null;
  /** The processor of its online payments; null for Stripe Connect. */
  paymentProcessor: string | null;
  depositProcessor: string | null;
  /** A demo store's trade (packages/db demo-stores.ts), null for any other store. */
  demoVertical?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Store data with role information for dashboard context
 * Matches StoreWithFullData from apps/web/lib/store-context.ts
 */
export type StoreData = BaseStoreData & {
  role: MemberRole;
};

/**
 * Store data a storefront procedure may read: the columns `storefrontProcedure`
 * selects once per request. Everything a service needs (identity, settings)
 * travels through the context so no service re-reads the store row.
 */
export type PublicStoreData = {
  id: string;
  slug: string;
  name: string;
  settings: StoreSettings | null;
  onboardingCompleted: boolean | null;
};

/**
 * Customer session data for storefront
 */
export type CustomerData = {
  id: string;
  storeId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
};

type TulipProductType = string;
type TulipProductSubtype = string;

type CalendarIntegrationState = {
  storeId: string;
  google: {
    enabled: boolean;
    connected: boolean;
    configured: boolean;
    status: "disabled" | "active" | "needs_reconnect" | "error" | "syncing";
    accountEmail: string | null;
    calendarName: string | null;
    lastSyncAt: string | null;
    lastError: string | null;
    syncPendingReservations: boolean;
    cancelledReservationBehavior: "show" | "hide";
    pendingEvents: number;
    failedEvents: number;
  };
  ics: {
    token: string | null;
    connected: boolean;
  };
};

/**
 * Base context provided to all procedures
 */
export interface BaseContext {
  headers: Headers;
  /** Which way the call came in; the agent-ready procedures refuse a call without it. */
  transport?: Transport;
  /** What the app lends the agent-ready procedures (platform/ports.ts). */
  ports?: ApiPorts;
  /**
   * The call is the in-app assistant's, acting for the signed-in user's
   * session. Set only by the server code that builds the assistant's
   * clients (apps/web/lib/ai/assistant-api.ts), never read from a request:
   * no header, body or cookie sets it, and a transport handler never passes
   * it on. A session marked so is asked a person's approval for a branch
   * whose consequence is live (`levelOf`, platform/approval-rule.ts).
   */
  assistant?: true;
  /** Filled with the operation id of a write, for the transport to hand out. */
  receipt?: OperationReceipt;
  /**
   * Filled with who calls as the procedure learns it, for error tracking
   * (`reportUnexpectedErrors` in platform/error-reporting.ts sets it).
   */
  errorScope?: ErrorScope;
  /**
   * The answer's headers, on the dashboard's RPC endpoint only (oRPC's
   * response headers plugin): the onboarding's store step sets its cookies.
   */
  resHeaders?: Headers;
  getCurrentStore?: () => Promise<(StoreData & Record<string, unknown>) | null>;
  getCustomerSession?: (storeSlug: string) => Promise<{ customer: CustomerData } | null>;
  /**
   * The storefront visit's sales channel, read by the web app from its
   * channel cookie as its checkout reads it: "marketplace" for a visitor the
   * marketplace sent, null otherwise. A marketplace booking bills its pickup
   * day (`isMarketplaceBooking`).
   */
  salesChannel?: "marketplace" | null;
  getConnectedAccountPayoutPage?: (input: { accountId: string; cursor?: string }) => Promise<{
    items: Array<{
      id: string;
      amount: number;
      currency: string;
      status: "paid" | "pending" | "in_transit" | "failed" | "canceled" | "unknown";
      createdAt: number;
      arrivalAt: number;
      destinationLast4: string | null;
    }>;
    nextCursor: string | null;
  }>;
  dashboardReservationActions?: {
    updateReservation?: (
      reservationId: string,
      data: {
        startDate?: Date;
        endDate?: Date;
        /** The pickup day is not billed; absent: the reservation keeps its own. */
        pickupDayUnbilled?: boolean;
        items?: Array<{
          id?: string;
          productId?: string | null;
          quantity: number;
          unitPrice: number;
          depositPerUnit: number;
          isManualPrice?: boolean;
          pricingMode?: "hour" | "day" | "week";
          pricingKind?: "duration" | "fixed";
          tulipInsured?: boolean;
          productSnapshot: {
            name: string;
            description?: string | null;
            images?: string[];
          };
        }>;
        notifyCustomerByEmail?: boolean;
        tulipInsuranceOptIn?: boolean;
        overrideTurnoverBuffer?: boolean;
        allowOverbooking?: boolean;
        /** The total the form showed: the edit refuses to write another one. */
        expectedTotal?: number;
        /** The reservation the form loaded: the edit refuses to apply to another one. */
        loadedEditToken?: string;
        delivery?: {
          outbound: {
            method: "store" | "address";
            locationId?: string | null;
            address?: string;
            city?: string;
            postalCode?: string;
            country?: string;
            latitude?: number;
            longitude?: number;
          };
          return: {
            method: "store" | "address";
            locationId?: string | null;
            address?: string;
            city?: string;
            postalCode?: string;
            country?: string;
            latitude?: number;
            longitude?: number;
          };
        };
        /** The delivery fee set by hand; null leaves it to the store's rates; absent: as stored. */
        manualDeliveryFee?: number | null;
      },
    ) => Promise<{ success?: boolean; error?: string } & Record<string, unknown>>;
    previewReservationTulipQuote?: (
      reservationId: string,
      data: {
        startDate: Date;
        endDate: Date;
        tulipInsuranceOptIn?: boolean;
        items: Array<{
          productId?: string | null;
          quantity: number;
        }>;
      },
    ) => Promise<{
      mode: "required" | "optional" | "no_public";
      connected: boolean;
      inclusionEnabled: boolean;
      quoteUnavailable: boolean;
      quoteError: string | null;
      requestedOptIn: boolean;
      appliedOptIn: boolean;
      amount: number;
      insuredProductCount: number;
      uninsuredProductCount: number;
      insuredProductIds: string[];
    }>;
    previewManualTulipQuote?: (data: {
      customerId?: string;
      newCustomer?: {
        email: string;
        firstName: string;
        lastName: string;
        phone?: string;
      };
      startDate: Date;
      endDate: Date;
      tulipInsuranceOptIn?: boolean;
      items: Array<{
        productId: string;
        quantity: number;
      }>;
    }) => Promise<{
      mode: "required" | "optional" | "no_public";
      connected: boolean;
      inclusionEnabled: boolean;
      quoteUnavailable: boolean;
      quoteError: string | null;
      requestedOptIn: boolean;
      appliedOptIn: boolean;
      amount: number;
      insuredProductCount: number;
      uninsuredProductCount: number;
      insuredProductIds: string[];
    }>;
    createManualReservation?: (data: {
      customerId?: string;
      newCustomer?: {
        email: string;
        firstName: string;
        lastName: string;
        phone?: string;
      };
      startDate: Date;
      endDate: Date;
      items: Array<{
        productId: string;
        quantity: number;
        selectedAttributes?: Record<string, string>;
        priceOverride?: { unitPrice: number };
        /** Covered by the Tulip contract, chosen line by line. */
        tulipInsured?: boolean;
      }>;
      customItems?: Array<{
        name: string;
        description: string;
        unitPrice: number;
        deposit: number;
        quantity: number;
        pricingMode: "hour" | "day" | "week";
        /** One amount per unit whatever the length ("fixed"), or per period. */
        pricingKind?: "duration" | "fixed";
      }>;
      delivery?: {
        outbound: {
          method: "store" | "address";
          address?: string;
          city?: string;
          postalCode?: string;
          country?: string;
          latitude?: number;
          longitude?: number;
        };
        return: {
          method: "store" | "address";
          address?: string;
          city?: string;
          postalCode?: string;
          country?: string;
          latitude?: number;
          longitude?: number;
        };
        /** The owner delivers past the store's maximum distance all the same. */
        beyondRangeAccepted?: boolean;
      };
      /** The delivery fee for both legs, set by hand; absent: the store's rates give it. */
      manualDeliveryFee?: number;
      internalNotes?: string;
      discountAmount?: number;
      depositOverride?: number;
      tulipInsuranceOptIn?: boolean;
      sendConfirmationEmail?: boolean;
      sendAsQuote?: boolean;
      allowOverbooking?: boolean;
      /** The pickup day is not billed; absent: the store's rule decides. */
      pickupDayUnbilled?: boolean;
    }) => Promise<{
      success?: boolean;
      reservationId?: string;
      error?: string;
      /** The values of the error's message, such as the store's maximum distance. */
      errorParams?: Record<string, string | number>;
      shortfalls?: CapacityShortfall[];
    }>;
    getAvailableUnitsForReservationItem?: (reservationItemId: string) => Promise<{
      units?: Array<{ id: string; identifier: string; notes: string | null }>;
      assigned?: string[];
      error?: string;
    }>;
    assignUnitsToReservationItem?: (
      reservationItemId: string,
      unitIds: string[],
      options?: { overrideTurnoverBuffer?: boolean },
    ) => Promise<{
      success?: boolean;
      error?: string;
      bufferConflict?: boolean;
      failedUnitIds?: string[];
      warnings?: Array<{
        key: string;
        params?: Record<string, string | number>;
        details?: string;
      }>;
    }>;
    requestPayment?: (
      reservationId: string,
      data: {
        type: "rental" | "deposit" | "custom";
        /** A custom request's amount, as typed: the action judges this text. */
        amount?: string;
        channels: { email: boolean; sms: boolean };
        customMessage?: string;
      },
    ) => Promise<{
      success?: boolean;
      error?: string;
      paymentUrl?: string;
      /** Each channel tried, and whether it went out; a channel not tried is absent. */
      notificationResults?: { email?: boolean; sms?: boolean };
    }>;
    recordPayment?: (
      reservationId: string,
      data: {
        type: "rental" | "deposit" | "deposit_return" | "damage" | "adjustment";
        /** As typed: the action judges this text. */
        amount: string;
        method: "cash" | "card" | "transfer" | "check" | "other";
        paidAt?: Date;
        notes?: string;
      },
    ) => Promise<{
      success?: boolean;
      paymentId?: string;
      invoiceNumber?: string;
      error?: string;
    }>;
    refundManualPayment?: (
      reservationId: string,
      data: {
        paymentId: string;
        /** As typed: the action judges this text. */
        amount: string;
        method: "cash" | "card" | "transfer" | "check" | "other";
        notes?: string;
      },
    ) => Promise<{
      success?: boolean;
      refundPaymentId?: string;
      creditNoteNumber?: string;
      error?: string;
    }>;
    deletePayment?: (paymentId: string) => Promise<{ success?: boolean; error?: string }>;
    returnDeposit?: (
      reservationId: string,
      data: {
        /** As typed: the action judges this text. */
        amount: string;
        /** `online` asks the processor the deposit was paid on. */
        method: "cash" | "card" | "transfer" | "check" | "other" | "online";
        notes?: string;
      },
    ) => Promise<{
      success?: boolean;
      paymentId?: string;
      /** The processor took the refund and has yet to make it. */
      pending?: boolean;
      error?: string;
    }>;
    recordDamage?: (
      reservationId: string,
      data: {
        /** As typed: the action judges this text. */
        amount: string;
        method: "cash" | "card" | "transfer" | "check" | "other";
        notes: string;
      },
    ) => Promise<{ success?: boolean; paymentId?: string; error?: string }>;
    createDepositHold?: (reservationId: string) => Promise<
      {
        success?: boolean;
        error?: string;
        /**
         * The hold was refused on a card saved on an account the store left, and the
         * customer was asked to authorize the deposit again: emailed
         * (`fallbackLinkSent`), or not, the link for the store to send itself.
         */
        depositAuthorizationRequest?: { fallbackLinkSent: boolean; authorizationUrl: string };
        /** What Stripe said of a hold it refused: its codes, the PaymentIntent's status. */
        stripeCause?: {
          code: string | null;
          declineCode: string | null;
          intentStatus: string | null;
        };
      } & Record<string, unknown>
    >;
    captureDepositHold?: (
      reservationId: string,
      /** `amount` as typed: the action judges this text. */
      data: { amount: string; reason: string; proof?: File },
    ) => Promise<{ success?: boolean; error?: string } & Record<string, unknown>>;
    releaseDepositHold?: (
      reservationId: string,
    ) => Promise<{ success?: boolean; error?: string } & Record<string, unknown>>;
    getReservationPaymentMethod?: (reservationId: string) => Promise<unknown | null>;
    sendReservationEmail?: (
      reservationId: string,
      data: {
        templateId: string;
        customSubject?: string;
        customMessage?: string;
      },
    ) => Promise<{ success?: boolean; error?: string }>;
    getManualEmailRenderContext?: (reservationId: string) => Promise<
      | {
          store: {
            name: string;
            email?: string | null;
            phone?: string | null;
            address?: string | null;
            theme?: { mode?: "light" | "dark"; primaryColor?: string } | null;
            settings?: {
              currency?: string;
              country?: string;
              timezone?: string;
            } | null;
            emailSettings?: {
              pickupReminderContent?: EmailContentOverride;
              returnReminderContent?: EmailContentOverride;
            } | null;
          };
          customer: { firstName: string; lastName: string; email: string };
          reservation: ReservationLegFields & {
            id: string;
            number: string;
            startDate: string;
            endDate: string;
            totalAmount: string;
            depositAmount: string;
            currency?: string | null;
            placesRecorded?: boolean;
            items: {
              name: string;
              quantity: number;
              totalPrice: string;
              imageUrl?: string | null;
            }[];
            locale?: string | null;
          };
          reservationUrl: string;
          logoUrl: string | null;
          showPaymentCta: boolean;
          contractSigned: boolean;
          notificationContent?: {
            requestRejected?: EmailContentOverride;
            partialReturn?: EmailContentOverride;
            paymentRequested?: EmailContentOverride;
            depositAuthorizationRequested?: EmailContentOverride;
          } | null;
        }
      | { error: string }
    >;
    sendReservationModificationEmail?: (
      reservationId: string,
      data?: { previousPeriod?: { startDate: Date; endDate: Date } },
    ) => Promise<{ success?: boolean; error?: string }>;
    sendAccessLink?: (
      reservationId: string,
      data?: { customMessage?: string },
    ) => Promise<{ success?: boolean; error?: string } & Record<string, unknown>>;
    sendAccessLinkBySms?: (
      reservationId: string,
    ) => Promise<{ success?: boolean; error?: string } & Record<string, unknown>>;
  };
  dashboardIntegrationActions?: {
    listIntegrationsCatalog?: (input: {}) => Promise<
      | {
          categories: unknown[];
          integrations: unknown[];
        }
      | { error: string }
    >;
    listIntegrationsCategory?: (input: { category: string }) => Promise<
      | {
          category: string;
          categories: unknown[];
          integrations: unknown[];
        }
      | { error: string }
    >;
    getIntegrationDetail?: (input: { integrationId: string }) => Promise<
      | {
          integration: unknown;
        }
      | { error: string }
    >;
    setIntegrationEnabled?: (input: {
      integrationId: string;
      enabled: boolean;
    }) => Promise<{ success?: boolean; error?: string }>;
    getCalendarIntegrationState?: () => Promise<CalendarIntegrationState | { error: string }>;
    updateGoogleCalendarSettings?: (input: {
      syncPendingReservations: boolean;
      cancelledReservationBehavior: "show" | "hide";
    }) => Promise<{ success?: boolean; error?: string }>;
    resyncGoogleCalendar?: () => Promise<
      | {
          success: true;
          enqueued: number;
        }
      | { error: string }
    >;
    disconnectGoogleCalendar?: (input: {
      deleteEvents?: boolean;
    }) => Promise<{ success?: boolean; error?: string }>;
    getTulipIntegrationState?: () => Promise<
      | {
          connected: boolean;
          enabled: boolean;
          supportsMargin: boolean;
          inclusionEnabled: boolean;
          connectedAt: string | null;
          connectionIssue: string | null;
          calendlyUrl: string;
          settings: {
            publicMode: "required" | "optional" | "no_public";
            renterUid: string | null;
          };
          renters: Array<{ uid: string; enabled: boolean }>;
          tulipCatalog: Array<{
            type: string;
            label: string;
            subtypes: Array<{
              type: string;
              label: string;
            }>;
          }>;
          tulipProducts: Array<{
            id: string;
            title: string;
            louezManaged: boolean;
            margin: number | null;
            productType: string | null;
            productSubtype: string | null;
            purchasedDate: string | null;
            valueExcl: number | null;
            brand: string | null;
            model: string | null;
          }>;
          products: Array<{
            id: string;
            name: string;
            price: number;
            tulipProductId: string | null;
          }>;
        }
      | { error: string }
    >;
    getTulipProductState?: (input: { productId: string }) => Promise<
      | {
          connected: boolean;
          supportsMargin: boolean;
          connectedAt: string | null;
          connectionIssue: string | null;
          calendlyUrl: string;
          settings: {
            publicMode: "required" | "optional" | "no_public";
          };
          tulipCatalog: Array<{
            type: string;
            label: string;
            subtypes: Array<{
              type: string;
              label: string;
            }>;
          }>;
          tulipProducts: Array<{
            id: string;
            title: string;
            louezManaged: boolean;
            margin: number | null;
            productType: string | null;
            productSubtype: string | null;
            purchasedDate: string | null;
            valueExcl: number | null;
            brand: string | null;
            model: string | null;
          }>;
          product: {
            id: string;
            name: string;
            price: number;
            tulipProductId: string | null;
          };
        }
      | { error: string }
    >;
    connectTulipApiKey?: (input: {
      renterUid: string;
    }) => Promise<{ success?: boolean; error?: string }>;
    updateTulipConfiguration?: (input: {
      publicMode: "required" | "optional" | "no_public";
    }) => Promise<{ success?: boolean; error?: string }>;
    upsertTulipProductMapping?: (input: {
      productId: string;
      tulipProductId: string | null;
    }) => Promise<{ success?: boolean; error?: string }>;
    pushTulipProductUpdate?: (input: {
      productId: string;
      title?: string | null;
      productType?: TulipProductType | null;
      productSubtype?: TulipProductSubtype | null;
      purchasedDate?: string | null;
      brand?: string | null;
      model?: string | null;
      valueExcl?: number | null;
      margin?: number | null;
    }) => Promise<{ success?: boolean; error?: string }>;
    createTulipProduct?: (input: {
      productId: string;
      title?: string | null;
      productType?: TulipProductType | null;
      productSubtype?: TulipProductSubtype | null;
      purchasedDate?: string | null;
      brand?: string | null;
      model?: string | null;
      valueExcl?: number | null;
      margin?: number | null;
    }) => Promise<{ success?: boolean; error?: string }>;
    disconnectTulip?: () => Promise<{ success?: boolean; error?: string }>;
  };
  dashboardReferralActions?: {
    getRewardSummary?: () => Promise<{
      referrerReward: number;
      rewardValueCents: number;
      currency: string;
      freeReservationsRemaining: number;
      freeReservationsGranted: number;
      rewardKind: "free_reservations" | "invoice_credit";
    } | null>;
  };
}

/**
 * Dashboard context - authenticated user with store access
 */
export interface DashboardContext extends BaseContext {
  session: Session;
  store: StoreData;
  role: MemberRole;
}

/**
 * Storefront context - public or authenticated customer
 * Uses PublicStoreData (no role) since visitors are not store members
 */
export interface StorefrontContext extends BaseContext {
  storeSlug: string;
  store: PublicStoreData;
  customer: CustomerData | null;
  /** Per-request cache of availability computations, shared by every service the call touches. */
  availabilityMemo: AvailabilityMemo;
}
