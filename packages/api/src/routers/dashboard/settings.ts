import { DISTANCE_TERMS_LIMITS } from "@louez/utils";
import { z } from "zod";

import {
  PLAIN_TEXT_HELP,
  SETTINGS_LIMITS,
  createLocationInput,
  getSettingsInput,
  getSettingsOutput,
  locationOutput,
  setLocationActiveInput,
  updateBusinessHoursInput,
  updateBusinessHoursOutput,
  updateCompanyInput,
  updateCompanyOutput,
  updateDeliveryInput,
  updateDeliveryOutput,
  updateLegalInput,
  updateLegalOutput,
  updateLocationInput,
  updatePaymentInstructionsInput,
  updatePaymentInstructionsOutput,
  RESERVATION_LIST_HELP,
  updateReservationListInput,
  updateReservationListOutput,
  updateReservationRulesInput,
  updateReservationRulesOutput,
  updateStoreInfoInput,
  updateStoreInfoOutput,
  updateTaxesInput,
  updateTaxesOutput,
} from "../../contracts/settings";
import {
  getLegalProfileInput,
  getLegalProfileOutput,
  searchCompanyRegistryInput,
  searchCompanyRegistryOutput,
  upsertLegalProfileInput,
  upsertLegalProfileOutput,
} from "../../contracts/legal-profile";
import { DEPOSIT_RETURN_DEADLINE_DAYS_MAX } from "../../contracts/deposit-returns";
import { approvalAsked, restApprovalAsked } from "../../platform/approval-help";
import { platformErrors } from "../../platform/errors";
import {
  dashboardPageLinks,
  onlineStoreLinks,
  settingsLinks,
  type SettingsPage,
} from "../../platform/links";
import type { ProcedureScope } from "../../platform/permissions";
import { storeProcedure } from "../../platform/procedures";
import {
  createLocation,
  getSettings,
  setLocationActive,
  updateBusinessHours,
  updateCompany,
  updateDelivery,
  updateLegal,
  updateLocation,
  updatePaymentInstructions,
  updateReservationList,
  updateReservationRules,
  updateStoreInfo,
  updateTaxes,
  type SettingsPreview,
} from "../../services/settings";
import {
  getLegalProfile,
  resetInvoicingSetup,
  searchCompanyRegistry,
  upsertLegalProfile,
  type LegalProfilePreview,
} from "../../services/legal-profile";
import { confirmUnderLock, mayWrite, type ProductContext } from "./product-context";
import { sessionStoreProcedure } from "./session-procedures";
import { settingsActor, settingsUpdated } from "./settings-context";

/**
 * The store settings, on every transport: the dashboard's settings pages
 * (RPC), `/api/v1/settings` (OpenAPI) and the `settings_*` MCP tools of the
 * settings bundle. The logic is in services/settings.ts; this file holds the
 * contract, the rights and the confirmations.
 */

const READ: ProcedureScope = { domain: "settings", level: "read" };
/** The dashboard lets only members who manage settings change them. */
const WRITE: ProcedureScope = { domain: "settings", level: "write", role: "manage_settings" };

const LINKS_HELP =
  "Its `links` hold the dashboard page of these settings and, once the store is online, its storefront, the URLs to give the user.";

const CONFIRM_HELP =
  "Customers see this change at checkout, so when it changes something the first call answers CONFIRMATION_REQUIRED with a preview of each value before and after.";

/** The REST reference's own texts (`.route({ description })`), for a developer. */
const REST_LINKS_NOTE =
  "`links.dashboard` is the page of these settings in the Louez dashboard; once the store is online, `links.storefront` is its storefront's home.";

const REST_SEND_ONLY =
  "Send only the fields to change; a request with none is refused with `NOTHING_TO_UPDATE`.";

const REST_CONFIRMS =
  "asks for a confirmation first (412 `CONFIRMATION_REQUIRED`) on a key that asks for confirmations, with each value before and after in the preview";

const REST_RICH_TEXT = `${PLAIN_TEXT_HELP} A text too long once saved as HTML is refused with \`TEXT_TOO_LONG\`, one nested too deep with \`TEXT_TOO_DEEP\`.`;

const links = (context: ProductContext, page: SettingsPage) =>
  settingsLinks(context.ports.urls, context.store, page);

/** The confirmation of a settings write, bound to each value it changes. */
const confirmChanges = (context: ProductContext, path: readonly string[], input: unknown) =>
  confirmUnderLock<SettingsPreview>(context, path, input, (preview) => ({
    // What customers see or pay from now on: the store can set it back.
    consequences: ["change"],
    state: preview.changes,
    details: { changes: preview.changes },
  }));

// --- Read --------------------------------------------------------------------

const get = storeProcedure
  .meta({
    capability: "settings.get",
    scope: READ,
    mcp: {
      name: "settings_get",
      title: "Get Store Settings",
      description: `Everything a store is set up with, in one call: its info and contact (store), company (country, time zone, currency, billing address), legal texts (whether the terms and the legal notice are set and their length; pass includeLegalTexts: true for the full texts, before editing them), the storefront (web address, URL, theme, logos, banner photos, whether search engines may index it), reservation rules (booking mode, durations, notice, buffers, extensions, the deposit return deadline), the reservations table's default columns (reservationList), business hours and closures, delivery and pickup points (locations), taxes, and payments (whether Stripe takes them, and the instructions customers read to pay another way). Each section has its settings_update_* tool, which takes the field names shown here (the legal texts as cgv and legalNotice). ${LINKS_HELP}`,
      bundle: "settings",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "GET",
    path: "/settings",
    description: `Returns everything the store is set up with: its info and contact (\`store\`), the company (country, time zone, currency, billing address), the legal texts, the storefront (web address, URL, tagline, language, \`allowSearchIndexing\`, appearance), the reservation rules (the deposit return deadline among them), the reservations table's default columns (\`reservationList\`), the business hours and closures, delivery, the pickup points (\`locations\`), taxes, and \`payments\`: the processor that opens online payments (\`processor\`, null while none can), whether Stripe Connect takes them, and the instructions customers read to pay another way. The terms and the legal notice come as a summary, whether each is set and its length; \`includeLegalTexts=true\` adds their full text, up to ${SETTINGS_LIMITS.richText.toLocaleString("en-US")} characters each. Each section is changed by its own \`PATCH /settings/…\` operation, which takes the field names shown here (the legal texts as \`cgv\` and \`legalNotice\`). ${REST_LINKS_NOTE} Each pickup point and the storefront come with their own \`links\`.`,
  })
  .input(getSettingsInput)
  .output(getSettingsOutput)
  .handler(async ({ context, input }) => {
    const { row: _row, ...settings } = await getSettings(context.actor.storeId, {
      includeLegalTexts: input.includeLegalTexts,
    });
    return {
      ...settings,
      locations: settings.locations.map((location) => ({
        ...location,
        links: links(context, "delivery"),
      })),
      storefront: {
        ...settings.storefront,
        url: context.ports.urls.storefront(settings.storefront.slug, "/"),
        links: onlineStoreLinks(context.ports.urls, context.store, "identity"),
      },
      links: links(context, "company"),
    };
  });

// --- Store info, company, legal ----------------------------------------------

const updateStoreInfoProcedure = storeProcedure
  .meta({
    capability: "settings.updateStoreInfo",
    scope: WRITE,
    mcp: {
      name: "settings_update_store_info",
      title: "Update Store Information",
      description: `Change the store's name, description and contact details (email, phone, address, coordinates), as the storefront shows them. Send only the fields to change; null clears one. Send latitude and longitude with a new address: delivery distances are measured from them. The description takes plain text (blank lines make paragraphs) or simple HTML. ${PLAIN_TEXT_HELP} Returns the store info. ${LINKS_HELP}`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/store-info",
    description: `Changes the store's name, description and contact details (\`email\`, \`phone\`, \`address\`, \`latitude\`, \`longitude\`), as the storefront shows them. ${REST_SEND_ONLY} A null clears a field. Send \`latitude\` and \`longitude\` with a new address: delivery distances are measured from them. The description takes plain text (blank lines make paragraphs) or simple HTML, sanitised before it is saved. ${REST_RICH_TEXT} Returns the store info. \`links.dashboard\` is the identity page of the online store editor; once the store is online, \`links.storefront\` is its storefront's home.`,
  })
  .input(updateStoreInfoInput)
  .output(updateStoreInfoOutput)
  .handler(async ({ context, input }) => {
    const { store } = await updateStoreInfo(settingsActor(context), input);
    return {
      store,
      links: onlineStoreLinks(context.ports.urls, { ...context.store, ...store }, "identity"),
    };
  });

const updateCompanyProcedure = storeProcedure
  .meta({
    capability: "settings.updateCompany",
    scope: WRITE,
    sensitive: "money",
    mcp: {
      name: "settings_update_company",
      title: "Update Company Details",
      description: `Change the company's country, the store's time zone, the currency of every price, and the billing address printed on contracts and invoices. Send only the fields to change. The time zone is one of the country's, from stores_list_timezones: opening hours stay the same on the store's clock, reservations keep their real moment and their price. A new country, time zone or currency changes what customers see and pay: the first call answers CONFIRMATION_REQUIRED with a preview. Returns the company settings. ${LINKS_HELP}`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/company",
    description: `Changes the company's country, the store's time zone, the currency and the billing address printed on contracts and invoices. Every date and opening hour follows \`timezone\`, one of the time zones \`GET /stores/timezones\` lists for the store's country; another one is refused with \`TIMEZONE_NOT_IN_COUNTRY\`. A new country keeps the time zone when it has it too, and takes its own main one otherwise. After a new time zone, opening hours stay the same on the store's clock, and existing reservations keep their real moment and their price. New reservations use the new currency for their prices, deposits and payments. A currency Louez does not take is refused with \`CURRENCY_NOT_SUPPORTED\`, unless it is the store's current one sent back unchanged. ${REST_SEND_ONLY} A new country, time zone or currency ${REST_CONFIRMS}; the billing address alone is saved directly. Returns the company settings. ${REST_LINKS_NOTE}`,
  })
  .input(updateCompanyInput)
  .output(updateCompanyOutput)
  .handler(async ({ context, input, path }) => ({
    company: await updateCompany(settingsActor(context), input, {
      confirm: confirmChanges(context, path, input),
    }),
    links: links(context, "company"),
  }));

const updateLegalProcedure = storeProcedure
  .meta({
    capability: "settings.updateLegal",
    scope: WRITE,
    mcp: {
      name: "settings_update_legal",
      title: "Update Legal Texts",
      description: `Change the store's legal texts: terms and conditions (cgv), legal notice, whether the full terms are printed in rental contracts, and the storefront's footer note. Send only the fields to change; null clears a text. Texts take plain text (blank lines make paragraphs) or simple HTML, ${SETTINGS_LIMITS.richText} characters at most. ${PLAIN_TEXT_HELP} Returns the legal texts, with the online store editor's legal page in \`links\`, the URL to give the user.`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/legal",
    description: `Changes the store's legal texts: the terms and conditions (\`cgv\`), the legal notice (\`legalNotice\`), whether the full terms are printed in every rental contract (\`includeCgvInContract\`), and the plain-text note at the bottom of the storefront's footer (\`footerNote\`, 500 characters at most). ${REST_SEND_ONLY} A null or blank text clears it. The terms and the legal notice take plain text (blank lines make paragraphs) or simple HTML, ${SETTINGS_LIMITS.richText.toLocaleString("en-US")} characters at most, sanitised before they are saved. ${REST_RICH_TEXT} \`GET /settings?includeLegalTexts=true\` returns the current texts. Returns the legal texts as saved, in HTML. \`links.dashboard\` is the legal page of the online store editor; once the store is online, \`links.storefront\` is its storefront's home.`,
  })
  .input(updateLegalInput)
  .output(updateLegalOutput)
  .handler(async ({ context, input }) => ({
    legal: await updateLegal(settingsActor(context), input),
    links: onlineStoreLinks(context.ports.urls, context.store, "legal"),
  }));

// --- Reservation rules and hours ---------------------------------------------

const updateReservationRulesProcedure = storeProcedure
  .meta({
    capability: "settings.updateReservationRules",
    scope: WRITE,
    sensitive: "money",
    mcp: {
      name: "settings_update_reservation_rules",
      title: "Update Reservation Rules",
      description: `Change how customers book: the booking mode (payment online, or request the store accepts), the share paid online, the shortest and longest rental, the notice before a rental starts, the buffer after each return, whether checkout asks for an address, extensions, whether the contract must be signed before pickup, whether the team marks reservations prepared before pickup, and the unbilled evening pickup (pickupDayUnbilled: { enabled, cutoffTime "HH:MM" }, null for off: a pickup at or after that time does not bill the pickup day; existing reservations keep their own choice); and the deposit return deadline, the calendar days after a return within which the store gives back a deposit it collected (null turns it off; changing it also needs payments write, PERMISSION_DENIED otherwise). Durations are in minutes. Send only the fields to change. Payment mode needs Stripe connected (STRIPE_REQUIRED otherwise). A change of the booking mode or of the share paid online is seen at checkout: the first call answers CONFIRMATION_REQUIRED with a preview. Returns the rules. ${LINKS_HELP}`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/reservation-rules",
    description: `Changes how customers book: the booking mode (\`payment\`: paid online at checkout; \`request\`: a request the store accepts or declines), whether an unanswered request already holds the stock, the share paid online (10 to 100 percent), the shortest and longest rental, the notice before a rental starts, the buffer after each return (a week at most), whether checkout asks for the customer's address, extensions, whether the contract must be signed before pickup (\`contractSignatureMode\`), whether the team marks confirmed reservations prepared before pickup (\`reservationPreparationEnabled\`, off by default), and the unbilled evening pickup (\`pickupDayUnbilled\`: \`{ enabled, cutoffTime }\`, \`cutoffTime\` as \`HH:MM\` on 24 hours, \`null\` for off): a new reservation picked up at or after that time and returned on a later day does not bill its pickup day, and is billed per day from the day after pickup through the return day; hourly, half-day and flat-rate products are not affected, the goods stay booked from the pickup, and a reservation keeps the choice made at its creation when the rule changes. It also sets the deposit return deadline (\`depositReturnDeadlineDays\`): the calendar days after a return within which the store gives back a deposit it collected, 1 to ${DEPOSIT_RETURN_DEADLINE_DAYS_MAX}, or \`null\` for none; past it, what is left to give back shows on the reservation and in the inbox (\`deposit_return_overdue\`), and no payment changes either way. Changing it also needs payments write: refused with \`PERMISSION_DENIED\` otherwise. Durations are in minutes, a year at most. ${REST_SEND_ONLY} Refused with \`SETTINGS_INVALID\` when the shortest rental would be longer than the longest, and with \`STRIPE_REQUIRED\` when switching to \`payment\` while the store's Stripe account does not take charges. A change of the booking mode or of the share paid online ${REST_CONFIRMS}. Returns the rules. ${REST_LINKS_NOTE}`,
  })
  .input(updateReservationRulesInput)
  .output(updateReservationRulesOutput)
  .handler(async ({ context, input, path }) => {
    // The deposit return deadline decides what shows as money owed to customers.
    if (input.depositReturnDeadlineDays !== undefined && !mayWrite(context, "payments")) {
      throw platformErrors.permissionDenied("payments:write");
    }
    return {
      reservationRules: await updateReservationRules(settingsActor(context), input, {
        confirm: confirmChanges(context, path, input),
      }),
      links: links(context, "reservations"),
    };
  });

/**
 * The approval of new payment instructions: they say where customers send their money, so
 * a person approves what an agent writes there, whatever the connection's option.
 */
const confirmPaymentInstructions = (
  context: ProductContext,
  path: readonly string[],
  input: unknown,
) =>
  confirmUnderLock<SettingsPreview>(
    context,
    path,
    input,
    (preview) => ({
      consequences: ["money"],
      state: preview.changes,
      details: { changes: preview.changes },
    }),
    WRITE,
  );

const updatePaymentInstructionsProcedure = storeProcedure
  .meta({
    capability: "settings.updatePaymentInstructions",
    scope: WRITE,
    sensitive: "money",
    personApproval: true,
    mcp: {
      name: "settings_update_payment_instructions",
      title: "Update Payment Instructions",
      description: `Change how customers are told to pay the store outside online payment: a text (bank details, mobile money, cash or card at pickup) and an https link to a payment page of the store's own. They read it when they book, by e-mail and on their booking, while something is left to pay; Louez charges nothing by it, and the store records what it receives. Send only the fields to change; null clears one. Write only what the user gave you: customers send their money there. ${approvalAsked("a preview of the text and the link")} Returns the instructions. ${LINKS_HELP}`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/payment-instructions",
    description: `Changes how customers are told to pay the store outside online payment: \`text\` (bank details, cash or card at pickup), plain text with its line breaks, and \`link\`, an \`https\` payment page of the store's own. Customers read it when they book, by e-mail and on their booking, while something is left to pay. Louez charges nothing by it: record what the store receives with \`POST /reservations/{reservationId}/payments\`. ${REST_SEND_ONLY} Null clears a field. ${restApprovalAsked("a preview of the text and the link")} Returns the instructions. ${REST_LINKS_NOTE}`,
  })
  .input(updatePaymentInstructionsInput)
  .output(updatePaymentInstructionsOutput)
  .handler(async ({ context, input, path }) => ({
    instructions: await updatePaymentInstructions(settingsActor(context), input, {
      confirm: confirmPaymentInstructions(context, path, input),
    }),
    links: links(context, "paymentInstructions"),
  }));

const updateReservationListProcedure = storeProcedure
  .meta({
    capability: "settings.updateReservationList",
    scope: WRITE,
    mcp: {
      name: "settings_update_reservation_list",
      title: "Update Reservation Table Columns",
      description: `Set which columns the dashboard's reservations table shows by default, for everyone in the store, and in which order. ${RESERVATION_LIST_HELP} Every column but items sorts the list: reservations_list's sort of the same name. Send the columns in the order to show, each with visible true or false, at least one shown; columns left out come after, in Louez's order. Each member may still change the table in their own browser, and their reset brings back this default. settings_get gives the current one (reservationList). Returns the columns, with the reservations table in \`links\`, the URL to give the user.`,
      bundle: "settings",
      effect: "overwrite",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/reservation-list",
    description: `Sets the columns the dashboard's reservations table shows by default, for every member of the store, and their order. ${RESERVATION_LIST_HELP} Every column but items sorts the list: the \`sort\` of the same name on \`GET /reservations\`. \`columns\` lists them in the order to show, each \`{ "id", "visible" }\`: an unknown id, a column sent twice or a layout that would show none is refused with a validation error, and the columns left out come after the others, in Louez's order, shown except \`items\`. Only this setting is written; the store's other settings stay as they are. A member's own layout, kept in their browser, wins over it until they reset it. Returns every column as saved. \`links.dashboard\` is the reservations table.`,
  })
  .input(updateReservationListInput)
  .output(updateReservationListOutput)
  .handler(async ({ context, input }) => ({
    reservationList: await updateReservationList(settingsActor(context), input),
    links: dashboardPageLinks(
      context.ports.urls,
      context.store,
      "/dashboard/reservations?view=list&display=table",
    ),
  }));

const updateBusinessHoursProcedure = storeProcedure
  .meta({
    capability: "settings.updateBusinessHours",
    scope: WRITE,
    mcp: {
      name: "settings_update_business_hours",
      title: "Update Business Hours",
      description: `Change the store's opening hours and closures: pickups and returns are only offered within them. Days are named (monday…sunday), each open or closed with up to 4 ranges (HH:mm, in the store's time zone); days left out stay as they are. closurePeriods replaces every closure, the current ones included (settings_get lists them): whole days, or with startTime and endTime a timeMode of continuous (closed without a break from the start date and time to the end date and time, e.g. Dec 20 21:00 to Jan 15 07:00) or daily (closed every day of the period between those hours). Returns the hours. ${LINKS_HELP}`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/business-hours",
    description: `Changes the opening hours and closures; with \`enabled: true\`, pickups and returns are only offered within them, and with \`enabled: false\` the store takes bookings at any time. \`schedule\` names the days to change (\`monday\` … \`sunday\`), each with \`isOpen\` and up to ${SETTINGS_LIMITS.rangesPerDay} \`ranges\` of \`openTime\` and \`closeTime\` (HH:mm, in the store's time zone); days left out stay as they are. \`closurePeriods\` replaces every closure, ${SETTINGS_LIMITS.closurePeriods} at most: whole days, or with \`startTime\` and \`endTime\` a \`timeMode\` of \`continuous\` (closed without a break from the start date and time to the end date and time) or \`daily\` (closed every day of the period between those hours, the default). Send the current ones, as \`GET /settings\` returns them with their \`id\`, along with your change to keep them. ${REST_SEND_ONLY} Returns the hours. ${REST_LINKS_NOTE}`,
  })
  .input(updateBusinessHoursInput)
  .output(updateBusinessHoursOutput)
  .handler(async ({ context, input }) => ({
    businessHours: await updateBusinessHours(settingsActor(context), input),
    links: links(context, "hours"),
  }));

// --- Delivery and pickup points ----------------------------------------------

const updateDeliveryProcedure = storeProcedure
  .meta({
    capability: "settings.updateDelivery",
    scope: WRITE,
    sensitive: "money",
    mcp: {
      name: "settings_update_delivery",
      title: "Update Delivery Settings",
      description: `Change delivery to the customer's address: on or off, its mode, the unit distances are counted in (distanceUnit: km or mi), the fee per unit (pricePerDistanceUnit) and the lowest fee (decimal strings in the store's currency), the distance offered on each leg in that unit (freeDistance: a leg up to it is free, a longer one pays for the rest only), the farthest distance in that unit (maximumDistance), the order amount from which it is free, whether customers may pick one of the store's pickup points, and whether each product may set its own pickup or delivery (perProductDeliveryModeEnabled, off by default: products then follow these settings, whatever deliveryMode they keep). Send only the fields to change. Nothing is converted: another distanceUnit needs pricePerDistanceUnit, and maximumDistance and freeDistance when the store has them (DISTANCE_TERMS_REQUIRED otherwise). pricePerKm and maximumDistanceKm are null for a store in mi, which refuses them (DISTANCE_UNIT_MISMATCH). Delivery needs the store's coordinates (STORE_COORDINATES_REQUIRED otherwise). ${CONFIRM_HELP} Returns the delivery settings. ${LINKS_HELP}`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/delivery",
    description: `Changes delivery to the customer's address: on or off (\`enabled\`), its \`mode\` (\`optional\`: the customer chooses pickup or delivery; \`required\`: outbound delivery is mandatory; \`included\`: mandatory and free), the unit distances are counted in (\`distanceUnit\`: \`km\` or \`mi\`), the fee per unit (\`pricePerDistanceUnit\`), the distance offered on each leg in that unit (\`freeDistance\`, ${DISTANCE_TERMS_LIMITS.freeDistance.max} at most with two decimals, null for none: a leg up to it is free, a longer one pays for the rest only), the lowest fee per charged leg, the farthest distance in that unit (\`maximumDistance\`, ${DISTANCE_TERMS_LIMITS.maximumDistance.max} at most, null for no limit), the order amount from which it is free, the smallest order delivered, whether customers may choose one of the store's active pickup points (\`multiLocationEnabled\`), and whether each product may set its own pickup or delivery while delivery is on (\`perProductDeliveryModeEnabled\`, off by default: every product then follows these settings, and the \`deliveryMode\` products keep applies again once it is on). Amounts are decimal strings in the store's currency, such as \`"1.50"\`; \`freeDistance\` is one in \`distanceUnit\`. ${REST_SEND_ONLY} Nothing is converted: another \`distanceUnit\` needs \`pricePerDistanceUnit\`, and \`maximumDistance\` and \`freeDistance\` when the store has them, or it is refused with \`DISTANCE_TERMS_REQUIRED\`. \`pricePerKm\` and \`maximumDistanceKm\` say the same for a store in kilometres; they are null for a store in miles, which refuses them with \`DISTANCE_UNIT_MISMATCH\`. Distances are measured from the store: while delivery is on, a store without coordinates is refused with \`STORE_COORDINATES_REQUIRED\` (\`PATCH /settings/store-info\` sets them). Any change ${REST_CONFIRMS}. Returns the delivery settings. ${REST_LINKS_NOTE}`,
  })
  .input(updateDeliveryInput)
  .output(updateDeliveryOutput)
  .handler(async ({ context, input, path }) => ({
    delivery: await updateDelivery(settingsActor(context), input, {
      confirm: confirmChanges(context, path, input),
    }),
    links: links(context, "delivery"),
  }));

const createLocationProcedure = storeProcedure
  .meta({
    capability: "settings.createLocation",
    scope: WRITE,
    mcp: {
      name: "settings_create_location",
      title: "Add Pickup Point",
      description: `Add a pickup and return point customers can choose at checkout (once the delivery settings allow pickup points): a name, an address, and its coordinates when you have them. A store has 50 at most. Returns the point, with its id for settings_update_location. ${LINKS_HELP} An idempotency key makes a retry safe.`,
      bundle: "settings",
      effect: "additive",
      reach: "public",
    },
  })
  .route({
    method: "POST",
    path: "/settings/locations",
    description: `Adds a pickup and return point: a \`name\`, an \`address\`, and optionally its city, postal code, country (the store's by default) and coordinates. Customers can choose it at checkout once \`multiLocationEnabled\` is on (\`PATCH /settings/delivery\`). A new point is active. A store has ${SETTINGS_LIMITS.locations} at most: one more is refused with \`LOCATION_LIMIT_REACHED\`. Returns the point with its \`id\`. ${REST_LINKS_NOTE}`,
  })
  .input(createLocationInput)
  .output(locationOutput)
  .handler(async ({ context, input }) => ({
    ...(await createLocation(settingsActor(context), input)),
    links: links(context, "delivery"),
  }));

const updateLocationProcedure = storeProcedure
  .meta({
    capability: "settings.updateLocation",
    scope: WRITE,
    mcp: {
      name: "settings_update_location",
      title: "Update Pickup Point",
      description: `Change a pickup point: send its id and only the fields to change; null clears one. Returns the point. ${LINKS_HELP}`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/locations/{id}",
    description: `Changes a pickup point. ${REST_SEND_ONLY} A null clears an optional field (city, postal code, country, coordinates). An unknown id answers \`LOCATION_NOT_FOUND\`. Returns the point. ${REST_LINKS_NOTE}`,
  })
  .input(updateLocationInput)
  .output(locationOutput)
  .handler(async ({ context, input }) => ({
    ...(await updateLocation(settingsActor(context), input)),
    links: links(context, "delivery"),
  }));

const setLocationActiveProcedure = storeProcedure
  .meta({
    capability: "settings.setLocationActive",
    scope: WRITE,
    mcp: {
      name: "settings_set_location_active",
      title: "Turn Pickup Point On or Off",
      description: `Show (true) or hide (false) a pickup point at checkout. Reservations that already use it keep it. Returns the point. ${LINKS_HELP}`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "POST",
    path: "/settings/locations/{id}/active",
    description: `Shows (\`isActive: true\`) or hides (\`false\`) a pickup point at checkout. Reservations that already use it keep it. An unknown id answers \`LOCATION_NOT_FOUND\`. Returns the point. ${REST_LINKS_NOTE}`,
  })
  .input(setLocationActiveInput)
  .output(locationOutput)
  .handler(async ({ context, input }) => ({
    ...(await setLocationActive(settingsActor(context), input)),
    links: links(context, "delivery"),
  }));

// --- Taxes -------------------------------------------------------------------

const updateTaxesProcedure = storeProcedure
  .meta({
    capability: "settings.updateTaxes",
    scope: WRITE,
    sensitive: "money",
    mcp: {
      name: "settings_update_taxes",
      title: "Update Taxes",
      description: `Change the store's taxes: on or off, the default rate in percent (20 for 20 %), whether prices include tax (inclusive, TTC) or have it added (exclusive, HT), the tax's label and the store's tax number. Send only the fields to change; null clears the label or the number. ${CONFIRM_HELP} Returns the taxes. ${LINKS_HELP}`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/taxes",
    description: `Changes the store's taxes: on or off, the default rate in percent (0 to 100; 20 for 20 %), whether prices include tax (\`inclusive\`) or have it added (\`exclusive\`), the tax's label on documents (20 characters at most) and the store's tax number (30 at most). ${REST_SEND_ONLY} A null clears the label or the number. Any change ${REST_CONFIRMS}. Returns the taxes. ${REST_LINKS_NOTE}`,
  })
  .input(updateTaxesInput)
  .output(updateTaxesOutput)
  .handler(async ({ context, input, path }) => ({
    taxes: await updateTaxes(settingsActor(context), input, {
      confirm: confirmChanges(context, path, input),
    }),
    links: links(context, "taxes"),
  }));

// --- Legal identity ------------------------------------------------------------

const getLegalProfileProcedure = storeProcedure
  .meta({
    capability: "settings.getLegalProfile",
    scope: READ,
    mcp: {
      name: "settings_get_legal_profile",
      title: "Get Legal Profile",
      description: `The store's legal identity, as invoices, contracts and the legal notice name it: legal name, legal form, company number (SIREN in France), SIRET, VAT number, trade register city, share capital, registered office, and the electronic invoicing switches. Null until the store saved one (settings_update_legal_profile). ${LINKS_HELP}`,
      bundle: "settings",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "GET",
    path: "/settings/legal-profile",
    description: `Returns the store's legal identity, as invoices, contracts and the legal notice name it: legal name and form, company number (the SIREN in France, the BCE number in Belgium), SIRET, VAT number, trade register city, share capital, registered office, and the electronic invoicing settings (\`invoicingEnabled\`, \`vatRegime\`, \`hasVatOnDebits\`). \`profile\` is null until the store saved one with \`PATCH /settings/legal-profile\`. ${REST_LINKS_NOTE}`,
  })
  .input(getLegalProfileInput)
  .output(getLegalProfileOutput)
  .handler(async ({ context }) => ({
    profile: await getLegalProfile(context.actor.storeId),
    links: links(context, "invoicing"),
  }));

const searchCompanyRegistryProcedure = storeProcedure
  .meta({
    capability: "settings.searchCompanyRegistry",
    scope: READ,
    mcp: {
      name: "settings_search_company_registry",
      title: "Search Company Registry",
      description:
        "Look a French company up in the public registry (recherche-entreprises.api.gouv.fr) by its name, SIREN or SIRET, to fill the store's legal identity without typing it. Returns up to 8 matches with their SIREN, SIRET, legal name, legal form, VAT number, registered office and whether the company is still active. A match maps onto settings_update_legal_profile: siren as companyNumber, address as registeredAddress, postalCode as registeredPostalCode, city as registeredCity. `available: false`: the registry did not answer.",
      bundle: "settings",
      reach: "provider",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "GET",
    path: "/settings/company-registry",
    description:
      "Looks a French company up in the public registry (recherche-entreprises.api.gouv.fr) by `query`: its name, SIREN or SIRET, 3 to 120 characters. Returns up to 8 matches, each with its SIREN, SIRET, legal name, legal form, VAT number, registered office, trade register city and whether it is still active. A match maps onto `PATCH /settings/legal-profile`: `siren` as `companyNumber`, `address` as `registeredAddress`, `addressComplement` as `registeredAddressComplement`, `postalCode` as `registeredPostalCode`, `city` as `registeredCity`; the other fields keep their names. `available: false` means the registry did not answer, and `results` is empty.",
  })
  .input(searchCompanyRegistryInput)
  .output(searchCompanyRegistryOutput)
  .handler(({ input }) => searchCompanyRegistry(input.query));

const upsertLegalProfileProcedure = storeProcedure
  .meta({
    capability: "settings.upsertLegalProfile",
    scope: WRITE,
    sensitive: "money",
    mcp: {
      name: "settings_update_legal_profile",
      title: "Update Legal Profile",
      description: `Save the store's legal identity: legal name, legal form, company number (the SIREN in France, 9 digits), SIRET, VAT number, trade register city, share capital and registered office. A first save needs legalName, legalForm, companyNumber, registeredAddress, registeredPostalCode and registeredCity (country defaults to the store's); later, send only the fields to change, and null clears an optional one. Turning electronic invoicing on or off, or changing the VAT regime, changes how the store's invoices reach the tax network: that call answers CONFIRMATION_REQUIRED with a preview. The identity alone saves directly. Returns the profile. ${LINKS_HELP}`,
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/legal-profile",
    description: `Saves the store's legal identity: legal name and form, company number (the SIREN in France, 9 digits; the BCE number in Belgium, 10), SIRET (14 digits), VAT number, trade register city, share capital (a decimal string), registered office, and the electronic invoicing settings. A first save needs \`legalName\`, \`legalForm\`, \`companyNumber\`, \`registeredAddress\`, \`registeredPostalCode\` and \`registeredCity\`; \`country\` defaults to the store's. Later, send only the fields to change; null clears an optional one. A profile missing a required field, or with one in the wrong format, is refused with \`LEGAL_PROFILE_INVALID\`, each field and its problem in \`details.problems\`. With \`invoicingEnabled: true\`, Louez generates the store's invoices; it needs \`vatRegime\`. The setting itself transmits nothing: an invoice goes to the tax network only when the store has an active SuperPDP integration and its legal profile is in France or Belgium, and is otherwise marked not applicable for transmission. A change of \`invoicingEnabled\`, \`vatRegime\` or \`hasVatOnDebits\` ${REST_CONFIRMS}; the identity alone is saved directly. Returns the profile. ${REST_LINKS_NOTE}`,
  })
  .input(upsertLegalProfileInput)
  .output(upsertLegalProfileOutput)
  .handler(async ({ context, input, path }) => {
    const settings = context.store.settings;
    const profile = await upsertLegalProfile(settingsActor(context), input, {
      fallbackCountry: settings?.billingAddress?.country ?? settings?.country ?? "FR",
      confirm: confirmUnderLock<LegalProfilePreview>(context, path, input, (preview) => ({
        consequences: ["change"],
        state: preview.changes,
        details: { changes: preview.changes },
      })),
    });
    return { profile, links: links(context, "invoicing") };
  });

/** Replays the invoicing setup from its first step: development only. */
const resetInvoicingSetupProcedure = sessionStoreProcedure("settings.resetInvoicingSetup", WRITE)
  .meta({ sensitive: "destructive" })
  .input(z.object({}))
  .output(z.object({ ok: z.literal(true) }))
  .handler(async ({ context }) => {
    await resetInvoicingSetup(context.actor.storeId);
    settingsUpdated(context, "invoicing");
    return { ok: true as const };
  });

export const dashboardSettingsRouter = {
  get,
  updateStoreInfo: updateStoreInfoProcedure,
  updateCompany: updateCompanyProcedure,
  updateLegal: updateLegalProcedure,
  updateReservationRules: updateReservationRulesProcedure,
  updatePaymentInstructions: updatePaymentInstructionsProcedure,
  updateReservationList: updateReservationListProcedure,
  updateBusinessHours: updateBusinessHoursProcedure,
  updateDelivery: updateDeliveryProcedure,
  createLocation: createLocationProcedure,
  updateLocation: updateLocationProcedure,
  setLocationActive: setLocationActiveProcedure,
  updateTaxes: updateTaxesProcedure,
  getLegalProfile: getLegalProfileProcedure,
  searchCompanyRegistry: searchCompanyRegistryProcedure,
  upsertLegalProfile: upsertLegalProfileProcedure,
  resetInvoicingSetup: resetInvoicingSetupProcedure,
};
