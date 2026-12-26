import {
  CONTRACT_SIGNATURE_MODES,
  DISTANCE_UNITS,
  DURATION_ROUNDING_MODES,
  RESERVATION_LIST_COLUMNS,
  type DistanceUnit,
} from "@louez/types";
import {
  cancellationPolicySchema,
  closurePeriodSchema,
  closureTimeModeSchema,
  dayScheduleSchema,
  durationRoundingSchema,
  isPossiblePhoneNumberInput,
  PAYMENT_INSTRUCTIONS_MAX,
  paymentInstructionsTextSchema,
  paymentLinkSchema,
  pickupCutoffTimeSchema,
  pickupDayUnbilledRuleSchema,
  reservationListColumnsSchema,
  reservationListSettingsSchema,
} from "@louez/validations";
import {
  DISTANCE_TERMS_LIMITS,
  RICH_TEXT_MAX_DEPTH,
  WEEK_DAYS,
  type WeekDay,
} from "@louez/utils";
import { PROCESSOR_KEYS } from "@louez/payments/manifests";
import { z } from "zod";

import { apiError } from "../platform/errors";
import { DEPOSIT_RETURN_DEADLINE_DAYS_MAX } from "./deposit-returns";
import { resourceLinksSchema } from "./links";
import { appearanceView } from "./online-store";
import { countryField as anyCountryField, currencyField } from "./stores";
import { timezoneField } from "./timezones";

/**
 * The store settings contract: what a store needs before it goes live, read
 * in one call and written section by section (store info, company, legal
 * texts, reservation rules, business hours, delivery and pickup points,
 * taxes). No database here.
 */

/** What a MySQL TEXT column holds: the store's description, tagline, terms and legal notice. */
export const TEXT_COLUMN_BYTES = 65_535;

/** How a text field takes plain text, for its description. */
export const PLAIN_TEXT_HELP =
  "Plain text is fine; a `<` then a letter, later closed by `>`, reads as HTML, so to keep a literal < or > write it as &lt; or &gt;.";

/** Bounds checked before any lock. A store above one keeps what it has; it may not grow. */
export const SETTINGS_LIMITS = {
  /** Pickup and return points of a store. */
  locations: 50,
  /** Closure periods in the business hours. */
  closurePeriods: 200,
  /** Seasonal opening-hours schedules. */
  seasonalSchedules: 12,
  /** Opening ranges in one day. */
  rangesPerDay: 4,
  /** Characters of an editor HTML text (description, terms, legal notice). */
  richText: 100_000,
  /** Longest duration a rule takes: one year, in minutes. */
  maxMinutes: 525_600,
} as const;

const countryField = anyCountryField.describe("An ISO 3166-1 alpha-2 code (FR).");

/** Money in the store's currency, as a decimal string ("1.50"). */
const moneyField = (max: number) =>
  z
    .string()
    .regex(/^\d+(\.\d{1,4})?$/, "A decimal string such as 1.50")
    .refine((value) => Number(value) <= max, `At most ${max}`);

const optionalText = (max: number) => z.string().trim().max(max).nullable();

// --- Sections as they are read ---------------------------------------------

const dayScheduleView = z.object({
  isOpen: z.boolean(),
  ranges: z.array(z.object({ openTime: z.string(), closeTime: z.string() })),
});

const weekScheduleView = z.object(
  Object.fromEntries(WEEK_DAYS.map((day) => [day, dayScheduleView])) as Record<
    WeekDay,
    typeof dayScheduleView
  >,
);

const closurePeriodView = z.object({
  id: z.string(),
  name: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  timeMode: closureTimeModeSchema
    .optional()
    .describe(
      "With startTime and endTime: continuous = closed without a break from startDate at startTime to endDate at endTime; daily = closed every day of the period from startTime to endTime.",
    ),
  reason: z.string().optional(),
});

const seasonalScheduleView = z.object({
  id: z.string(),
  name: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  schedule: weekScheduleView,
});

export const storeInfoView = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  /** Editor HTML. */
  description: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  /** False while the store has not been launched: its storefront answers 404. */
  online: z.boolean(),
});

export const companyView = z.object({
  country: z.string().nullable(),
  /** An IANA zone of the country or of its territories: every date and opening hour is in it. */
  timezone: z.string().nullable(),
  currency: z.string(),
  billingAddress: z.object({
    sameAsStore: z.boolean(),
    address: z.string().nullable(),
    city: z.string().nullable(),
    postalCode: z.string().nullable(),
    country: z.string().nullable(),
  }),
});

export const legalView = z.object({
  /** Terms and conditions (CGV), editor HTML. */
  cgv: z.string().nullable(),
  /** Legal notice (mentions légales), editor HTML. */
  legalNotice: z.string().nullable(),
  includeCgvInContract: z.boolean(),
  /** Plain text at the bottom of the storefront footer. */
  footerNote: z.string().nullable(),
});

export const reservationRulesView = z.object({
  reservationMode: z.enum(["payment", "request"]),
  pendingBlocksAvailability: z.boolean(),
  onlinePaymentDepositPercentage: z.number().int(),
  minRentalMinutes: z.number().int(),
  maxRentalMinutes: z.number().int().nullable(),
  advanceNoticeMinutes: z.number().int(),
  turnoverBufferMinutes: z.number().int(),
  requireCustomerAddress: z.boolean(),
  automaticExtensions: z.boolean(),
  maxExtensionDays: z.number().int().nullable(),
  contractSignatureMode: z.enum(CONTRACT_SIGNATURE_MODES),
  reservationPreparationEnabled: z.boolean(),
  cancellationPolicy: cancellationPolicySchema,
  durationRounding: z.enum(DURATION_ROUNDING_MODES),
  /** Unbilled evening pickup; null: off. */
  pickupDayUnbilled: z
    .object({ enabled: z.boolean(), cutoffTime: pickupCutoffTimeSchema })
    .nullable(),
  /** Calendar days after a return to give back a deposit collected; null: no deadline, nothing followed. */
  depositReturnDeadlineDays: z.number().int().nullable(),
});

export const reservationListView = z.object({
  /** Every data column of the dashboard's reservations table, in the order shown. */
  columns: z.array(z.object({ id: z.enum(RESERVATION_LIST_COLUMNS), visible: z.boolean() })),
});

export const businessHoursView = z.object({
  enabled: z.boolean(),
  schedule: weekScheduleView,
  closurePeriods: z.array(closurePeriodView),
  seasonalSchedules: z.array(seasonalScheduleView),
});

export const deliveryView = z.object({
  enabled: z.boolean(),
  mode: z.enum(["optional", "required", "included"]),
  multiLocationEnabled: z.boolean(),
  perProductDeliveryModeEnabled: z.boolean(),
  /** The unit of `pricePerDistanceUnit` and `maximumDistance`. */
  distanceUnit: z.enum(DISTANCE_UNITS),
  pricePerDistanceUnit: z.string(),
  /** Null when the store counts in miles. */
  pricePerKm: z.string().nullable(),
  minimumFee: z.string(),
  /** Null: no limit. */
  maximumDistance: z.number().nullable(),
  /** Distance offered on each leg, in `distanceUnit`, as a decimal string; null: none. */
  freeDistance: z.string().nullable(),
  /** Null without a limit, and when the store counts in miles. */
  maximumDistanceKm: z.number().nullable(),
  freeDeliveryThreshold: z.string().nullable(),
  minimumOrderAmountForDelivery: z.string().nullable(),
  currency: z.string(),
});

export const locationView = z.object({
  id: z.string(),
  name: z.string(),
  address: z.string(),
  city: z.string().nullable(),
  postalCode: z.string().nullable(),
  country: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  isActive: z.boolean(),
  /** The store's delivery and pickup settings page. */
  links: resourceLinksSchema,
});

export const taxesView = z.object({
  enabled: z.boolean(),
  /** Percent, such as 20 for 20 %. */
  defaultRate: z.number(),
  /** inclusive: prices include tax (TTC); exclusive: tax is added on top (HT). */
  displayMode: z.enum(["inclusive", "exclusive"]),
  taxLabel: z.string().nullable(),
  taxNumber: z.string().nullable(),
});

// --- settings.get -----------------------------------------------------------

export const getSettingsInput = z.object({
  // A GET takes it from the query string, as "true" or "false".
  includeLegalTexts: z
    .union([z.boolean(), z.enum(["true", "false"]).transform((value) => value === "true")])
    .optional()
    .describe(
      "true returns the full terms and legal notice (up to 100,000 characters each). Left out, they come as a summary: whether each is set and its length.",
    ),
});

/** A legal text as settings.get shows it by default: set or not, and how long. */
const legalTextSummary = z.object({
  set: z.boolean(),
  /** Characters of its editor HTML. */
  length: z.number().int(),
  /** The editor HTML, only with includeLegalTexts. */
  text: z.string().nullable().optional(),
});

export const legalSummaryView = z.object({
  cgv: legalTextSummary,
  legalNotice: legalTextSummary,
  includeCgvInContract: z.boolean(),
  footerNote: z.string().nullable(),
  /** When the store's settings last changed (any of them): no date is kept per text. */
  updatedAt: z.date(),
  /** Whether `text` holds the full texts (includeLegalTexts). */
  textsIncluded: z.boolean(),
});

const paymentInstructionsView = z.object({
  /** Plain text; null when the store says nothing. */
  text: z.string().nullable(),
  /** The store's own https payment page; null for none. */
  link: z.string().nullable(),
});

export const getSettingsOutput = z.object({
  store: storeInfoView,
  company: companyView,
  legal: legalSummaryView,
  reservationRules: reservationRulesView,
  /** The reservations table's columns as the store shows them by default. */
  reservationList: reservationListView,
  businessHours: businessHoursView,
  delivery: deliveryView,
  locations: z.array(locationView),
  taxes: taxesView,
  storefront: z.object({
    /** The store's web address; online_store_update_slug moves it. */
    slug: z.string(),
    /** The storefront's home; it answers the public once the store is online. */
    url: z.string(),
    /** Editor HTML, a short lead under the name on the home page. */
    tagline: z.string().nullable(),
    /** The storefront's fallback language (ISO 639-1); null follows the visitor's browser. */
    locale: z.string().nullable(),
    /**
     * False: the store is hidden from search engines and AI assistants, and kept off the
     * marketplace. online_store_update changes it, in its seo section.
     */
    allowSearchIndexing: z.boolean(),
    appearance: appearanceView,
    /** The online store editor. */
    links: resourceLinksSchema,
  }),
  payments: z.object({
    /** Whether Stripe Connect takes payments: also what card deposits and refunds from Louez need. */
    stripeChargesEnabled: z.boolean(),
    /** What opens the store's online payments; null while nothing can, and customers then book by request. */
    processor: z.enum(["stripe_connect", ...PROCESSOR_KEYS]).nullable(),
    /** How customers pay outside online payment, shown on their booking while money is due. */
    instructions: paymentInstructionsView,
  }),
  /** The store's settings in the dashboard and, once it is online, its storefront. */
  links: resourceLinksSchema,
});

// --- Writes -----------------------------------------------------------------

export const updateStoreInfoInput = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(255)
    .optional()
    .describe("The store's name, as customers see it."),
  description: z
    .string()
    .max(SETTINGS_LIMITS.richText)
    .nullable()
    .optional()
    .describe(
      `What the store rents, shown on the storefront. Plain text or simple HTML; null clears it. ${PLAIN_TEXT_HELP}`,
    ),
  email: z
    .email()
    .max(255)
    .nullable()
    .optional()
    .describe("Contact e-mail shown to customers; null clears it."),
  phone: z
    .string()
    .trim()
    .max(50)
    .refine((value) => isPossiblePhoneNumberInput(value), "Not a phone number")
    .nullable()
    .optional()
    .describe("Contact phone shown to customers, in international format (+33…); null clears it."),
  address: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .nullable()
    .optional()
    .describe("The store's postal address, on one line; null clears it."),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});
export type UpdateStoreInfoInput = z.infer<typeof updateStoreInfoInput>;

export const updateStoreInfoOutput = z.object({ store: storeInfoView, links: resourceLinksSchema });

const billingAddressInput = z.discriminatedUnion("sameAsStore", [
  z.object({ sameAsStore: z.literal(true) }),
  z.object({
    sameAsStore: z.literal(false),
    address: z.string().trim().max(500),
    city: z.string().trim().max(255),
    postalCode: z.string().trim().max(20),
    country: countryField,
  }),
]);

export const updateCompanyInput = z.object({
  country: countryField
    .optional()
    .describe(
      "Where the company is. A store whose time zone is not in the new country moves to that country's main one, unless `timezone` says which.",
    ),
  timezone: timezoneField
    .optional()
    .describe(
      "The IANA time zone every date and opening hour follows, among those stores_list_timezones gives for the store's country (America/Los_Angeles). Reservations keep their real moment and their price.",
    ),
  currency: currencyField
    .optional()
    .describe(
      "The currency of every price, deposit and payment, as an ISO 4217 code (EUR). Existing reservations keep their own. A store set up in a currency the instance no longer offers may send it back unchanged.",
    ),
  billingAddress: billingAddressInput
    .optional()
    .describe(
      "The address printed on contracts and invoices: { sameAsStore: true }, or { sameAsStore: false, address, city, postalCode, country }.",
    ),
});
export type UpdateCompanyInput = z.infer<typeof updateCompanyInput>;

export const updateCompanyOutput = z.object({ company: companyView, links: resourceLinksSchema });

export const updateLegalInput = z.object({
  cgv: z
    .string()
    .max(SETTINGS_LIMITS.richText)
    .nullable()
    .optional()
    .describe(
      `Terms and conditions (CGV): plain text or simple HTML; null clears them. ${PLAIN_TEXT_HELP}`,
    ),
  legalNotice: z
    .string()
    .max(SETTINGS_LIMITS.richText)
    .nullable()
    .optional()
    .describe(
      `Legal notice (mentions légales): plain text or simple HTML; null clears it. ${PLAIN_TEXT_HELP}`,
    ),
  includeCgvInContract: z
    .boolean()
    .optional()
    .describe("Print the full terms in every rental contract."),
  footerNote: optionalText(500)
    .optional()
    .describe(
      "Plain text at the bottom of the storefront footer (company id, accreditation); null clears it.",
    ),
});
export type UpdateLegalInput = z.infer<typeof updateLegalInput>;

export const updateLegalOutput = z.object({ legal: legalView, links: resourceLinksSchema });

const minutesField = (min: number) => z.number().int().min(min).max(SETTINGS_LIMITS.maxMinutes);

export const updateReservationRulesInput = z.object({
  reservationMode: z
    .enum(["payment", "request"])
    .optional()
    .describe(
      "payment: customers pay online when they book (needs Stripe connected). request: customers send a request the store accepts or declines, and pay later.",
    ),
  pendingBlocksAvailability: z
    .boolean()
    .optional()
    .describe("In request mode: whether an unanswered request already holds the stock."),
  onlinePaymentDepositPercentage: z
    .number()
    .int()
    .min(10)
    .max(100)
    .optional()
    .describe(
      "In payment mode: the share of the rental paid at booking, 10 to 100; the rest is paid at pickup.",
    ),
  minRentalMinutes: minutesField(0).optional().describe("Shortest rental, in minutes; 0 for none."),
  maxRentalMinutes: minutesField(1)
    .nullable()
    .optional()
    .describe("Longest rental, in minutes; null for no limit."),
  advanceNoticeMinutes: minutesField(0)
    .optional()
    .describe("How long before its start a rental may be booked, in minutes (1440 = a day)."),
  turnoverBufferMinutes: z
    .number()
    .int()
    .min(0)
    .max(10080)
    .optional()
    .describe(
      "Time after each return before the item can go out again, in minutes, a week at most.",
    ),
  requireCustomerAddress: z
    .boolean()
    .optional()
    .describe("Ask customers for their postal address at checkout."),
  automaticExtensions: z
    .boolean()
    .optional()
    .describe("Let customers extend a rental from their account."),
  maxExtensionDays: z
    .number()
    .int()
    .min(1)
    .max(365)
    .nullable()
    .optional()
    .describe("Longest extension a customer may ask, in days; null for no limit."),
  contractSignatureMode: z
    .enum(CONTRACT_SIGNATURE_MODES)
    .optional()
    .describe(
      "Marking a rental picked up while the customer has not signed the contract. optional: allowed. recommended: allowed, after a warning. required: refused until they sign.",
    ),
  reservationPreparationEnabled: z
    .boolean()
    .optional()
    .describe(
      "Whether the team marks confirmed reservations prepared before pickup (off by default). Turning it off hides the flag and keeps the marks already recorded.",
    ),
  cancellationPolicy: cancellationPolicySchema
    .optional()
    .describe(
      "Structured cancellation policy shown on the storefront product page, home reassurance, and checkout.",
    ),
  durationRounding: durationRoundingSchema
    .optional()
    .describe(
      'How mixed durations are billed: "exact" (linear proration) or "ceil_day" (round mixed multi-day or daily-base durations up to whole days).',
    ),
  pickupDayUnbilled: pickupDayUnbilledRuleSchema
    .nullable()
    .optional()
    .describe(
      'Unbilled evening pickup: { enabled, cutoffTime } with cutoffTime "HH:MM" on 24 hours (16:00 when left out). When enabled, a new reservation picked up at or after cutoffTime (store time) and returned on a later day does not bill its pickup day: it is billed per day, from the day after pickup through the return day. Hourly, half-day and flat-rate products are not affected, and the goods stay booked from the pickup. Each reservation keeps the choice made when it was created: changing this rule never reprices an existing one. null turns it off.',
    ),
  depositReturnDeadlineDays: z
    .number()
    .int()
    .min(1)
    .max(DEPOSIT_RETURN_DEADLINE_DAYS_MAX)
    .nullable()
    .optional()
    .describe(
      `How many calendar days after a rental's return the store gives back the deposit it collected, 1 to ${DEPOSIT_RETURN_DEADLINE_DAYS_MAX}: past them, what is left to give back shows as overdue on the reservation and in the inbox. null turns the follow-up off; no payment changes either way. Changing it needs write access to payments too.`,
    ),
});
export type UpdateReservationRulesInput = z.infer<typeof updateReservationRulesInput>;

export const updateReservationRulesOutput = z.object({
  reservationRules: reservationRulesView,
  links: resourceLinksSchema,
});

export const updatePaymentInstructionsInput = z.object({
  text: paymentInstructionsTextSchema
    .nullable()
    .optional()
    .describe(
      `How customers pay outside online payment, in the store's own words: bank details, cash or card at pickup. Plain text, line breaks kept, ${PAYMENT_INSTRUCTIONS_MAX} characters at most; null clears it.`,
    ),
  link: paymentLinkSchema
    .nullable()
    .optional()
    .describe(
      "An https page of the store's own where customers pay, such as https://paypal.me/your-store, shown as a button that names its site; null clears it.",
    ),
});
export type UpdatePaymentInstructionsInput = z.infer<typeof updatePaymentInstructionsInput>;

export const updatePaymentInstructionsOutput = z.object({
  instructions: paymentInstructionsView,
  links: resourceLinksSchema,
});

/** What a store's reservations table shows by default, and in which order. */
export const RESERVATION_LIST_HELP = `The data columns of the dashboard's reservations table are ${RESERVATION_LIST_COLUMNS.join(", ")}; the row's actions always stay at the right end.`;

export const updateReservationListInput = reservationListSettingsSchema.extend({
  columns: reservationListColumnsSchema.describe(
    `The columns in the order shown, each with visible true or false: { "id": "amount", "visible": true }. Each column at most once, at least one shown. Columns left out come after the others, in Louez's order (${RESERVATION_LIST_COLUMNS.join(", ")}), shown except items.`,
  ),
});
export type UpdateReservationListInput = z.infer<typeof updateReservationListInput>;

export const updateReservationListOutput = z.object({
  reservationList: reservationListView,
  links: resourceLinksSchema,
});

const dayScheduleInput = dayScheduleSchema.refine(
  (day) => day.ranges.length <= SETTINGS_LIMITS.rangesPerDay,
  `At most ${SETTINGS_LIMITS.rangesPerDay} ranges a day`,
);

/** A closure as the dashboard's dialog checks it; a new one may come without its id. */
const closurePeriodInput = z
  .object({
    id: z.string().min(1).max(64).optional().describe("Keep the id of a closure you send back."),
    name: z.string().min(1).max(100),
    startDate: z.string().max(40).describe("YYYY-MM-DD, included."),
    endDate: z.string().max(40).describe("YYYY-MM-DD, included."),
    startTime: z.string().max(5).optional().describe("HH:mm, for a closure of part of a day."),
    endTime: z.string().max(5).optional().describe("HH:mm, with startTime."),
    timeMode: closureTimeModeSchema
      .optional()
      .describe(
        "How startTime and endTime read. continuous: closed without a break from startDate at startTime to endDate at endTime (e.g. Dec 20 21:00 to Jan 15 07:00). daily (the default): closed every day of the period from startTime to endTime, which must then come after startTime.",
      ),
    reason: z.string().max(500).optional(),
  })
  .superRefine((value, ctx) => {
    const checked = closurePeriodSchema.safeParse({ ...value, id: value.id ?? "new" });
    if (checked.success) return;
    for (const issue of checked.error.issues) {
      ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
    }
  });

const isoDateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

const weekScheduleInput = z.object(
  Object.fromEntries(WEEK_DAYS.map((day) => [day, dayScheduleInput])) as Record<
    WeekDay,
    typeof dayScheduleInput
  >,
);

const seasonalScheduleInput = z
  .object({
    id: z.string().min(1).max(64).optional().describe("Keep the id of a season you send back."),
    name: z.string().trim().min(1).max(80),
    startDate: isoDateField.describe("YYYY-MM-DD, included."),
    endDate: isoDateField.describe("YYYY-MM-DD, included."),
    schedule: weekScheduleInput,
  })
  .refine((value) => value.startDate <= value.endDate, {
    message: "End date must be after or equal to start date",
    path: ["endDate"],
  });

export const updateBusinessHoursInput = z.object({
  enabled: z
    .boolean()
    .optional()
    .describe("false: the store takes bookings at any time; true: only within the hours below."),
  schedule: z
    .object(
      Object.fromEntries(WEEK_DAYS.map((day) => [day, dayScheduleInput.optional()])) as Record<
        WeekDay,
        z.ZodOptional<typeof dayScheduleInput>
      >,
    )
    .optional()
    .describe(
      'Days to change, by name: { "monday": { "isOpen": true, "ranges": [{ "openTime": "09:00", "closeTime": "12:00" }, { "openTime": "14:00", "closeTime": "18:00" }] } }. Times are HH:mm in the store\'s time zone; days left out stay as they are.',
    ),
  closurePeriods: z
    .array(closurePeriodInput)
    .max(SETTINGS_LIMITS.closurePeriods)
    .optional()
    .describe(
      'Replaces every closure (holidays, events): { name, startDate, endDate } as YYYY-MM-DD, both included, for whole days; add startTime and endTime (HH:mm) with timeMode "continuous" (closed from startDate startTime until endDate endTime) or "daily" (closed each day from startTime to endTime, the default). Send the current list with your change to keep the others.',
    ),
  seasonalSchedules: z
    .array(seasonalScheduleInput)
    .max(SETTINGS_LIMITS.seasonalSchedules)
    .optional()
    .describe(
      "Replaces every seasonal opening-hours schedule: { name, startDate, endDate, schedule }. Each overrides the default weekly schedule within [startDate, endDate] inclusive.",
    ),
});
export type UpdateBusinessHoursInput = z.infer<typeof updateBusinessHoursInput>;

export const updateBusinessHoursOutput = z.object({
  businessHours: businessHoursView,
  links: resourceLinksSchema,
});

const maximumDistanceField = z
  .number()
  .min(DISTANCE_TERMS_LIMITS.maximumDistance.min)
  .max(DISTANCE_TERMS_LIMITS.maximumDistance.max)
  .nullable();
const distancePriceField = moneyField(DISTANCE_TERMS_LIMITS.pricePerDistanceUnit.max);
/** To the hundredth: what a distance is shown and priced by. */
const freeDistanceField = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, "A decimal string with two decimals at most, such as 7.50")
  .refine(
    (value) => Number(value) <= DISTANCE_TERMS_LIMITS.freeDistance.max,
    `At most ${DISTANCE_TERMS_LIMITS.freeDistance.max}`,
  );

/** Strict: a value sent under a name it does not have is refused, never left out in silence. */
export const updateDeliveryInput = z.strictObject({
  enabled: z
    .boolean()
    .optional()
    .describe(
      "Offer delivery to the customer's address. Needs the store's coordinates (settings_update_store_info).",
    ),
  mode: z
    .enum(["optional", "required", "included"])
    .optional()
    .describe(
      "optional: the customer picks pickup or delivery; required: outbound delivery is mandatory; included: mandatory and free.",
    ),
  multiLocationEnabled: z
    .boolean()
    .optional()
    .describe("Let customers pick one of the store's active pickup points."),
  perProductDeliveryModeEnabled: z
    .boolean()
    .optional()
    .describe(
      "Let each product set its own pickup or delivery (its deliveryMode), while delivery is on. Off: every product follows these settings, and the modes products keep apply again once it is on.",
    ),
  distanceUnit: z
    .enum(DISTANCE_UNITS)
    .optional()
    .describe(
      "Unit the store counts its delivery distances in: km or mi. Another unit needs pricePerDistanceUnit, and maximumDistance and freeDistance when the store has them: nothing is converted.",
    ),
  pricePerDistanceUnit: distancePriceField
    .optional()
    .describe("Fee per kilometre or per mile (distanceUnit), in the store's currency."),
  pricePerKm: distancePriceField
    .optional()
    .describe("Same as pricePerDistanceUnit, for a store in km only."),
  minimumFee: moneyField(1000)
    .optional()
    .describe("Lowest fee for each charged leg, whatever the distance."),
  freeDistance: freeDistanceField
    .nullable()
    .optional()
    .describe(
      "Distance offered on each leg, in the store's distanceUnit: a leg up to it is free, a longer one pays for the rest only, at the lowest fee or above. Two decimals at most; null or 0 for none.",
    ),
  maximumDistance: maximumDistanceField
    .optional()
    .describe("Farthest delivery, in the store's distanceUnit; null for no limit."),
  maximumDistanceKm: maximumDistanceField
    .optional()
    .describe("Same as maximumDistance, for a store in km only."),
  freeDeliveryThreshold: moneyField(100_000)
    .nullable()
    .optional()
    .describe("Order amount from which delivery is free; null for never."),
  minimumOrderAmountForDelivery: moneyField(100_000)
    .nullable()
    .optional()
    .describe("Smallest order delivered; null for any."),
});
export type UpdateDeliveryInput = z.infer<typeof updateDeliveryInput>;

export const updateDeliveryOutput = z.object({
  delivery: deliveryView,
  links: resourceLinksSchema,
});

const locationFields = {
  name: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .describe('How customers see the point ("Plage du Moulin Blanc").'),
  address: z.string().trim().min(1).max(1000),
  city: z.string().trim().max(255).nullable().optional(),
  postalCode: z.string().trim().max(20).nullable().optional(),
  country: countryField.nullable().optional().describe("Defaults to the store's country."),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
};

export const createLocationInput = z.object(locationFields);
export type CreateLocationInput = z.infer<typeof createLocationInput>;

export const updateLocationInput = z.object({
  id: z.string().min(1).max(64),
  name: locationFields.name.optional(),
  address: locationFields.address.optional(),
  city: locationFields.city,
  postalCode: locationFields.postalCode,
  country: locationFields.country,
  latitude: locationFields.latitude,
  longitude: locationFields.longitude,
});
export type UpdateLocationInput = z.infer<typeof updateLocationInput>;

export const setLocationActiveInput = z.object({
  id: z.string().min(1).max(64),
  isActive: z
    .boolean()
    .describe("false hides the point from checkout; its past reservations keep it."),
});

export const locationOutput = locationView;

export const updateTaxesInput = z.object({
  enabled: z.boolean().optional().describe("Show and charge tax on prices."),
  defaultRate: z.number().min(0).max(100).optional().describe("Percent, such as 20 for 20 %."),
  displayMode: z
    .enum(["inclusive", "exclusive"])
    .optional()
    .describe("inclusive: prices include tax (TTC); exclusive: tax is added on top (HT)."),
  taxLabel: optionalText(20)
    .optional()
    .describe('The tax\'s name on documents ("TVA", "VAT"); null for the default.'),
  taxNumber: optionalText(30).optional().describe("The store's tax number; null clears it."),
});
export type UpdateTaxesInput = z.infer<typeof updateTaxesInput>;

export const updateTaxesOutput = z.object({ taxes: taxesView, links: resourceLinksSchema });

// --- Errors -----------------------------------------------------------------

export const settingsErrors = {
  coordinatesRequired: () =>
    apiError("BAD_REQUEST", "STORE_COORDINATES_REQUIRED", {
      message:
        "Delivery is measured from the store, which has no coordinates yet. Set its latitude and longitude with settings_update_store_info first.",
      i18nKey: "errors.storeCoordinatesNotConfigured",
    }),
  distanceUnitMismatch: (distanceUnit: DistanceUnit, fields: readonly string[]) =>
    apiError("BAD_REQUEST", "DISTANCE_UNIT_MISMATCH", {
      message: `This store counts its distances in ${distanceUnit}, so it takes no ${fields.join(" or ")}. Send pricePerDistanceUnit and maximumDistance, in ${distanceUnit}, instead.`,
      i18nKey: "errors.invalidData",
      details: { distanceUnit, fields: [...fields] },
    }),
  distanceTermsRequired: (distanceUnit: DistanceUnit) =>
    apiError("BAD_REQUEST", "DISTANCE_TERMS_REQUIRED", {
      message: `Louez converts no price or distance on its own. Send pricePerDistanceUnit, maximumDistance (null for no limit) and freeDistance (null for none), in ${distanceUnit}, along with distanceUnit.`,
      i18nKey: "errors.invalidData",
      details: { distanceUnit },
    }),
  stripeRequired: () =>
    apiError("PRECONDITION_FAILED", "STRIPE_REQUIRED", {
      message:
        "Online payment needs a payment processor, and this store has none that takes its currency. The user connects one in the dashboard (Settings > Payments): Stripe, or another with its key. Until then, keep the request mode.",
      i18nKey: "errors.stripeRequiredForPaymentMode",
    }),
  locationNotFound: (id: string) =>
    apiError("NOT_FOUND", "LOCATION_NOT_FOUND", {
      message: `No pickup point ${id} in this store. List them with settings_get.`,
      i18nKey: "errors.locationNotFound",
      details: { id },
    }),
  locationLimit: (limit: number) =>
    apiError("BAD_REQUEST", "LOCATION_LIMIT_REACHED", {
      message: `A store has ${limit} pickup points at most. Deactivate or reuse one instead.`,
      i18nKey: "errors.locationLimitReached",
      details: { limit },
    }),
  textTooDeep: (field: string) =>
    apiError("BAD_REQUEST", "TEXT_TOO_DEEP", {
      message: `The ${field} nests its HTML tags more than ${RICH_TEXT_MAX_DEPTH} levels deep; no editor writes that. Send plain text or simpler HTML.`,
      i18nKey: "errors.invalidData",
      details: { field, maxDepth: RICH_TEXT_MAX_DEPTH },
    }),
  textTooLong: (field: string, bytes: number) =>
    apiError("BAD_REQUEST", "TEXT_TOO_LONG", {
      message: `The ${field} is too long once saved (${bytes} bytes of HTML; ${TEXT_COLUMN_BYTES} at most). Shorten it.`,
      i18nKey: "errors.invalidData",
      details: { field, bytes, maxBytes: TEXT_COLUMN_BYTES },
    }),
  nothingToUpdate: () =>
    apiError("BAD_REQUEST", "NOTHING_TO_UPDATE", {
      message: "Send at least one field to change.",
      i18nKey: "errors.invalidData",
    }),
  rangeInvalid: (message: string) =>
    apiError("BAD_REQUEST", "SETTINGS_INVALID", {
      message,
      i18nKey: "errors.invalidData",
    }),
} as const;
