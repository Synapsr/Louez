import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { ApiEvent } from "@louez/api";
import type { SettingsSection } from "@louez/api/platform/ports";

import { logReservationGateRefusal } from "@/lib/billing/reservation-gate";
import { syncSuperPdpVatRegime } from "@/lib/integrations/providers/superpdp/company";
import {
  notifyCustomerCreated,
  notifyNotificationSettingsUpdated,
  notifyProductCreated,
  notifyProductUpdated,
  notifyStoreSettingsUpdated,
  notifyTeamMemberInvited,
} from "@/lib/discord/platform-notifications";
import {
  captureProductServerEvent,
  captureReservationActionSucceeded,
} from "@/lib/product-analytics/analytics";
import { captureStripeAccountMigrationEvent } from "@/lib/product-analytics/stripe-account-migration";
import { invalidateStoreViewport } from "@/lib/storefront/get-store-viewport";
import {
  productAnalyticsEvents,
  reservationAnalyticsActions,
} from "@/lib/product-analytics/analytics-events";

const STRIPE_MIGRATION_STEP_EVENTS = {
  started: productAnalyticsEvents.stripeAccountMigrationStarted,
  resumed: productAnalyticsEvents.stripeAccountMigrationResumed,
  canceled: productAnalyticsEvents.stripeAccountMigrationCanceled,
  prompt_dismissed: productAnalyticsEvents.stripeAccountMigrationPromptDismissed,
} as const;

/**
 * The app's effects of a write the agent-ready API committed
 * (`ApiPorts.afterCommit`): the dashboard pages it changes are revalidated
 * now, the platform notification and the analytics event run once the
 * answer is sent. Never throws.
 */
export function runAfterCommit(event: ApiEvent): void {
  try {
    for (const slug of staleViewports(event)) invalidateStoreViewport(slug);
    for (const path of pathsToRevalidate(event)) {
      if (typeof path === "string") revalidatePath(path);
      else revalidatePath(path.path, path.type);
    }
  } catch (error) {
    console.error("Revalidation after an API write failed:", error);
  }

  const effect = backgroundEffect(event);
  if (!effect) return;
  const run = () => effect().catch((error) => console.error("An API write effect failed:", error));
  try {
    after(run);
  } catch {
    // Outside a request (a script): run it now, without waiting.
    void run();
  }
}

/** What each step of an inspection is to analytics. */
const INSPECTION_ACTIONS = {
  departure: {
    created: reservationAnalyticsActions.startDepartureInspection,
    completed: reservationAnalyticsActions.completeDepartureInspection,
    signed: reservationAnalyticsActions.signDepartureInspection,
  },
  return: {
    created: reservationAnalyticsActions.startReturnInspection,
    completed: reservationAnalyticsActions.completeReturnInspection,
    signed: reservationAnalyticsActions.signReturnInspection,
  },
} as const;

/** The stores whose cached storefront theme colour no longer holds. */
function staleViewports(event: ApiEvent): string[] {
  if (event.type === "store.storefrontUpdated" && event.themeChanged) return [event.store.slug];
  // A page visited at the new address before the move cached the default theme.
  if (event.type === "store.slugChanged") return [event.previousSlug, event.store.slug];
  // A visit before the launch cached the default theme of a store it could not find.
  if (event.type === "store.launched") return [event.store.slug];
  return [];
}

/** The pages each settings section shows, as its former server action revalidated them. */
function settingsPaths(
  section: SettingsSection,
  storeSlug: string,
): Array<string | { path: string; type: "layout" }> {
  switch (section) {
    case "company":
      return ["/dashboard/settings", "/dashboard/settings/company", "/dashboard"];
    case "reservationRules":
      return ["/dashboard/settings/reservations", "/dashboard/settings", "/dashboard"];
    case "paymentInstructions":
      return [{ path: "/dashboard/settings/payments", type: "layout" }];
    case "reservationList":
      return ["/dashboard/reservations"];
    case "businessHours":
      // Every storefront page of the store: the layout covers the product pages too.
      return [
        "/dashboard/settings/hours",
        "/dashboard/settings",
        { path: `/${storeSlug}`, type: "layout" },
      ];
    case "delivery":
      return ["/dashboard/settings/delivery", "/dashboard/settings"];
    case "locations":
      return ["/dashboard/settings/delivery"];
    case "taxes":
      return ["/dashboard/settings/taxes", { path: "/dashboard/products", type: "layout" }];
    case "storeInfo":
      return ["/dashboard"];
    case "legal":
      return [];
    case "inspections":
      return ["/dashboard/settings/inspections"];
    case "promoCodes":
      return ["/dashboard/settings/promo-codes"];
    case "notifications":
      return ["/dashboard/settings/notifications"];
    case "reviewBooster":
      // The storefront shows the reviews.
      return ["/dashboard/settings/review-booster", `/${storeSlug}`];
    case "reviewBoosterTemplate":
      return ["/dashboard/settings/review-booster"];
    case "marketplace":
      return ["/dashboard/settings/marketplace", "/dashboard/settings"];
    case "invoicing":
      return ["/dashboard/settings/invoicing"];
  }
}

function pathsToRevalidate(event: ApiEvent): Array<string | { path: string; type: "layout" }> {
  switch (event.type) {
    case "product.created":
    case "products.changed":
      return ["/dashboard/products"];
    case "product.updated":
    case "product.units.changed":
      return ["/dashboard/products", `/dashboard/products/${event.productId}`];
    case "product.seasonalPricing.changed":
      return [`/dashboard/products/${event.productId}`];
    case "reservation.statusChanged":
      return ["/dashboard/reservations", `/dashboard/reservations/${event.reservationId}`];
    case "reservation.notesUpdated":
      return [`/dashboard/reservations/${event.reservationId}`];
    case "reservation.archiveChanged":
      return [
        "/dashboard/reservations",
        "/dashboard/reservations/archive",
        `/dashboard/reservations/${event.reservationId}`,
      ];
    case "reservation.returnsChanged":
      return ["/dashboard/reservations", `/dashboard/reservations/${event.reservationId}`];
    case "reservation.preparationChanged":
      return [`/dashboard/reservations/${event.reservationId}`, "/dashboard"];
    case "reservation.created":
      // As the dashboard's own creation revalidates them.
      return ["/dashboard/reservations", "/dashboard"];
    case "reservation.datesChanged":
    case "reservation.deliveryFeeChanged":
      // As the dashboard's edit revalidates: the customer's account too.
      return [
        `/${event.store.slug}/account`,
        "/dashboard/reservations",
        `/dashboard/reservations/${event.reservationId}`,
      ];
    case "reservation.dateChangeRejected":
      return [
        "/dashboard/reservations",
        `/dashboard/reservations/${event.reservationId}`,
        `/${event.store.slug}/account`,
      ];
    case "reservation.unitReassigned":
      return [
        "/dashboard/products",
        `/dashboard/products/${event.productId}`,
        `/dashboard/reservations/${event.reservationId}`,
      ];
    case "customer.created":
      return ["/dashboard/customers"];
    case "customer.changed":
      return ["/dashboard/customers", `/dashboard/customers/${event.customerId}`];
    case "inspection.changed":
      return [`/dashboard/reservations/${event.reservationId}`];
    case "store.settingsUpdated":
      return settingsPaths(event.section, event.store.slug);
    case "store.stripeAccountChanged":
    case "store.stripeMigrationStep":
      return ["/dashboard/settings/payments", "/dashboard/settings", "/dashboard"];
    case "store.paymentProcessorChanged":
      // Its storefront asks for a payment, or for a request, by what opens one.
      return [
        { path: "/dashboard/settings/payments", type: "layout" },
        "/dashboard/settings",
        "/dashboard",
        { path: `/${event.store.slug}`, type: "layout" },
      ];
    case "store.storefrontUpdated":
      return [];
    case "store.legalProfileUpdated":
      return ["/dashboard/settings/invoicing"];
    case "store.launched":
      // The dashboard's layout sent the store to the onboarding until now.
      return [
        { path: "/dashboard", type: "layout" },
        { path: `/${event.store.slug}`, type: "layout" },
      ];
    case "store.slugChanged":
      return [
        "/dashboard",
        "/dashboard/settings",
        "/online-store",
        `/${event.previousSlug}`,
        `/${event.store.slug}`,
      ];
    case "team.memberInvited":
    case "team.changed":
      return ["/dashboard/team"];
    case "reservation.gateRefused":
      return [];
  }
}

function backgroundEffect(event: ApiEvent): (() => Promise<void>) | null {
  const store = "store" in event ? event.store : null;
  if (!store) return null;
  const storeInfo = { id: store.id, name: store.name, slug: store.slug };

  switch (event.type) {
    case "product.created":
      return async () => {
        await Promise.all([
          notifyProductCreated(storeInfo, event.productName),
          captureProductServerEvent({
            distinctId: store.ownerUserId,
            event: productAnalyticsEvents.productCreated,
            properties: {
              feature: "product_catalog",
              surface: "dashboard",
              store_id: store.id,
              product_id: event.productId,
              // The dashboard, or the agent or API client that created it.
              created_from: event.transport === "rpc" ? "dashboard" : event.transport,
              ...event.facts,
            },
          }),
        ]);
      };
    case "reservation.created":
      // The event the dashboard's own creation sends, from where the booking was made.
      return () =>
        captureProductServerEvent({
          distinctId: store.ownerUserId,
          event: productAnalyticsEvents.dashboardReservationCreated,
          properties: {
            feature: "reservation_management",
            surface: event.facts.transport === "rpc" ? "dashboard" : "api",
            store_id: store.id,
            source: event.facts.transport === "rpc" ? "dashboard_procedure" : event.facts.transport,
            ...event.facts,
          },
        });
    case "product.updated":
      return () => notifyProductUpdated(storeInfo, event.productName);
    case "customer.created":
      return () => notifyCustomerCreated(storeInfo);
    case "team.memberInvited":
      return () => notifyTeamMemberInvited(storeInfo);
    case "store.stripeMigrationStep":
      // Counted on the member who took the step.
      return () =>
        captureStripeAccountMigrationEvent({
          distinctId: event.userId,
          storeId: store.id,
          event: STRIPE_MIGRATION_STEP_EVENTS[event.step],
          properties: event.surface ? { surface: event.surface } : undefined,
        });
    case "store.paymentProcessorChanged":
      return () =>
        captureProductServerEvent({
          distinctId: event.userId,
          event: productAnalyticsEvents.paymentProcessorChanged,
          properties: {
            feature: "payments",
            surface: "dashboard",
            store_id: store.id,
            processor: event.processor,
            action: event.action,
          },
        });
    case "store.legalProfileUpdated":
      // The PDP's e-reporting calendar follows the VAT regime (best effort).
      return () => syncSuperPdpVatRegime(store.id);
    case "store.settingsUpdated":
      // The company, reservation rules and notifications pages notify the platform; the others never did.
      if (event.section === "notifications") {
        return () => notifyNotificationSettingsUpdated(storeInfo);
      }
      return event.section === "company" || event.section === "reservationRules"
        ? () => notifyStoreSettingsUpdated(storeInfo)
        : null;
    case "inspection.changed":
      return () =>
        captureReservationActionSucceeded({
          distinctId: store.ownerUserId,
          storeId: store.id,
          reservationId: event.reservationId,
          action: INSPECTION_ACTIONS[event.inspectionType][event.step],
          properties: event.facts,
        });
    case "reservation.datesChanged":
    case "reservation.deliveryFeeChanged":
      // The dashboard's edit event, with who made it.
      return () =>
        captureReservationActionSucceeded({
          distinctId: store.ownerUserId,
          storeId: store.id,
          reservationId: event.reservationId,
          action: reservationAnalyticsActions.editReservation,
          properties: {
            reservation_status: event.status,
            item_count: event.itemCount,
            warning_count: event.type === "reservation.datesChanged" ? event.warningCount : 0,
            notify_customer: event.notifyCustomer,
            edited_from: event.transport === "rpc" ? "dashboard" : event.transport,
          },
        });
    case "reservation.gateRefused":
      return async () =>
        logReservationGateRefusal(
          { storeId: store.id, reason: event.reason },
          event.transport === "rpc" ? "dashboard" : event.transport === "mcp" ? "mcp" : "api",
        );
    default:
      return null;
  }
}
