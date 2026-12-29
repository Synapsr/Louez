import {
  db,
  lockStoreRow,
  markStore,
  markStoreReservations,
  storeLocations,
  stores,
  type Transaction,
} from "@louez/db";
import {
  DEFAULT_CONTRACT_SIGNATURE_MODE,
  DEFAULT_PICKUP_DAY_UNBILLED_CUTOFF,
  type BusinessHours,
  type DaySchedule,
  type DeliverySettings,
  type DistanceUnit,
  type SeasonalBusinessHours,
  type StoreSettings,
  type TaxSettings,
} from "@louez/types";
import {
  beforeTaxRateBps,
  getDistanceUnit,
  getMaxRentalMinutes,
  getMinRentalMinutes,
  getPricePerDistanceUnit,
  normalizeCurrency,
  hasRichTextContent,
  normalizeDaySchedule,
  toDistanceRate,
  WEEK_DAYS,
  type DistanceTerms,
} from "@louez/utils";
import {
  DEFAULT_CANCELLATION_POLICY,
  completeReservationListColumns,
  defaultBusinessHours,
  normalizeReservationListSettings,
} from "@louez/validations";
import { canTakeOnlinePayments, paymentCollectorOf } from "@louez/payments/collector";
import type { ProcessorKey } from "@louez/payments/manifests";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  SETTINGS_LIMITS,
  settingsErrors,
  type CreateLocationInput,
  type UpdateBusinessHoursInput,
  type UpdateCompanyInput,
  type UpdateDeliveryInput,
  type UpdateLegalInput,
  type UpdateLocationInput,
  type UpdatePaymentInstructionsInput,
  type UpdateReservationListInput,
  type UpdateReservationRulesInput,
  type UpdateStoreInfoInput,
  type UpdateTaxesInput,
} from "../contracts/settings";
import { timezoneErrors } from "../contracts/timezones";
import { platformErrors } from "../platform/errors";
import type { ApiEvent, ApiEventStore, SettingsSection } from "../platform/ports";
import { depositReturnDeadlineDays } from "./deposit-returns";
import type { ApprovalPresentation } from "./approval-display";
import { paymentInstructionsPresentation } from "./approval-presentations";
import { toAppearanceView } from "./online-store";
import { agentTextToStoredHtml } from "./rich-text";
import { assertStoreRegion } from "./store-regions";
import {
  chooseStoreTimezone,
  countUpcomingReservations,
  keepReservationPrices,
} from "./store-timezone";
import { raiseConfirmation, type ConfirmationRefusal } from "../platform/confirmation";

/**
 * The store settings an agent or the dashboard sets before a store goes
 * live: store info, company, legal texts, reservation rules, business hours,
 * delivery and pickup points, taxes.
 *
 * Every write locks the store row first (`SELECT … FOR UPDATE`, the first
 * read of its transaction), then reads the row and writes it back: the
 * `settings` JSON holds every section, so two writes of different sections
 * never lose each other's change. None of these checks read reservations, so
 * no other row is locked (DL-12).
 */

export interface SettingsActor {
  storeId: string;
  store: ApiEventStore;
  /** The app's effects, run after the commit (`ApiPorts.afterCommit`). */
  afterCommit: (event: ApiEvent) => void;
}

/** A change a preview shows: the value before and after. */
export interface SettingsChange {
  from: unknown;
  to: unknown;
}

/** What a sensitive settings write asks to confirm, under its lock. */
export interface SettingsPreview {
  summary: string;
  changes: Record<string, SettingsChange>;
}

/** The keys a store saved before it had any settings lacks. */
const SETTINGS_SEED = {
  reservationMode: "payment",
  minRentalMinutes: 60,
  maxRentalMinutes: null,
  advanceNoticeMinutes: 1440,
  turnoverBufferMinutes: 0,
} satisfies StoreSettings;

/** What the delivery page shows before delivery was ever saved. */
export const defaultDeliverySettings = (unit: DistanceUnit): DeliverySettings => ({
  enabled: false,
  mode: "optional",
  ...toDistanceRate(unit, 1.5),
  freeDistance: null,
  minimumFee: 10,
  maximumDistance: null,
  freeDeliveryThreshold: null,
  minimumOrderAmountForDelivery: null,
});

/** What the taxes page shows before taxes were ever saved. */
const TAX_DEFAULTS: TaxSettings = { enabled: false, defaultRate: 20, displayMode: "inclusive" };

// --- Reading ----------------------------------------------------------------

const storeColumns = {
  id: stores.id,
  name: stores.name,
  slug: stores.slug,
  description: stores.description,
  email: stores.email,
  phone: stores.phone,
  address: stores.address,
  latitude: stores.latitude,
  longitude: stores.longitude,
  onboardingCompleted: stores.onboardingCompleted,
  settings: stores.settings,
  cgv: stores.cgv,
  legalNotice: stores.legalNotice,
  includeCgvInContract: stores.includeCgvInContract,
  stripeAccountId: stores.stripeAccountId,
  stripeChargesEnabled: stores.stripeChargesEnabled,
  paymentProcessor: stores.paymentProcessor,
  tagline: stores.tagline,
  theme: stores.theme,
  logoUrl: stores.logoUrl,
  darkLogoUrl: stores.darkLogoUrl,
  faviconUrl: stores.faviconUrl,
  allowSearchIndexing: stores.allowSearchIndexing,
  updatedAt: stores.updatedAt,
};

type StoreRow = {
  [K in keyof typeof storeColumns]: (typeof stores.$inferSelect)[K];
};

/** Locks the store row, the first read of the transaction, and returns it. */
async function lockStore(tx: Transaction, storeId: string): Promise<StoreRow> {
  if (!(await lockStoreRow(tx, storeId))) throw platformErrors.noStore();
  const [row] = await tx.select(storeColumns).from(stores).where(eq(stores.id, storeId));
  if (!row) throw platformErrors.noStore();
  return row;
}

const settingsOf = (row: Pick<StoreRow, "settings">): StoreSettings => ({
  ...SETTINGS_SEED,
  ...row.settings,
});

const toNumber = (value: string | null): number | null => (value === null ? null : Number(value));

/** A stored amount as a decimal string: two digits at least, more when it has them. */
const toDecimal = (value: number): string =>
  Math.abs(Math.round(value * 100) - value * 100) < 1e-9 ? value.toFixed(2) : String(value);

const toDecimalOrNull = (value: number | null | undefined) =>
  value === null || value === undefined ? null : toDecimal(value);

export const toStoreInfoView = (row: StoreRow) => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  description: row.description,
  email: row.email,
  phone: row.phone,
  address: row.address,
  latitude: toNumber(row.latitude),
  longitude: toNumber(row.longitude),
  online: row.onboardingCompleted === true,
});

export const toCompanyView = (settings: StoreSettings) => {
  const billing = settings.billingAddress ?? { useSameAsStore: true };
  return {
    country: settings.country ?? null,
    timezone: settings.timezone ?? null,
    currency: normalizeCurrency(settings.currency),
    billingAddress: {
      sameAsStore: billing.useSameAsStore,
      address: billing.address ?? null,
      city: billing.city ?? null,
      postalCode: billing.postalCode ?? null,
      country: billing.country ?? null,
    },
  };
};

export const toLegalView = (row: StoreRow) => ({
  cgv: row.cgv,
  legalNotice: row.legalNotice,
  includeCgvInContract: row.includeCgvInContract,
  footerNote: settingsOf(row).footerNote ?? null,
});

/** The rules as the reservation rules page shows them, defaults included. */
export const toReservationRulesView = (settings: StoreSettings) => ({
  reservationMode: settings.reservationMode,
  pendingBlocksAvailability: settings.pendingBlocksAvailability ?? true,
  onlinePaymentDepositPercentage: settings.onlinePaymentDepositPercentage ?? 100,
  minRentalMinutes: getMinRentalMinutes(settings),
  maxRentalMinutes: getMaxRentalMinutes(settings),
  advanceNoticeMinutes: settings.advanceNoticeMinutes ?? 1440,
  turnoverBufferMinutes: settings.turnoverBufferMinutes ?? 0,
  requireCustomerAddress: settings.requireCustomerAddress ?? false,
  automaticExtensions: settings.automaticExtensions ?? true,
  maxExtensionDays: settings.maxExtensionDays ?? null,
  contractSignatureMode: settings.contractSignatureMode ?? DEFAULT_CONTRACT_SIGNATURE_MODE,
  reservationPreparationEnabled: settings.reservationPreparationEnabled ?? false,
  cancellationPolicy: settings.cancellationPolicy
    ? {
        enabled: settings.cancellationPolicy.enabled,
        freeCancellationHours: settings.cancellationPolicy.freeCancellationHours ?? null,
        tiers: settings.cancellationPolicy.tiers ?? [],
        customNote: settings.cancellationPolicy.customNote ?? null,
      }
    : DEFAULT_CANCELLATION_POLICY,
  durationRounding: settings.durationRounding ?? "exact",
  pickupDayUnbilled: settings.pickupDayUnbilled
    ? {
        enabled: settings.pickupDayUnbilled.enabled,
        cutoffTime: settings.pickupDayUnbilled.cutoffTime || DEFAULT_PICKUP_DAY_UNBILLED_CUTOFF,
      }
    : null,
  depositReturnDeadlineDays: depositReturnDeadlineDays(settings),
});
type ReservationRules = ReturnType<typeof toReservationRulesView>;

/** The reservations table's default columns, every one of them, as the store keeps them. */
export const toReservationListView = (settings: StoreSettings) =>
  normalizeReservationListSettings(settings.reservationList);

const normalizeWeeklySchedule = (
  raw: Partial<BusinessHours["schedule"]> | undefined,
): BusinessHours["schedule"] => {
  const schedule = {} as BusinessHours["schedule"];
  for (let day = 0; day < 7; day += 1) {
    const key = day as keyof BusinessHours["schedule"];
    const value = raw?.[key] ?? defaultBusinessHours.schedule[key];
    schedule[key] = normalizeDaySchedule(value as unknown as Record<string, unknown>);
  }
  return schedule;
};

const toNamedSchedule = (
  schedule: BusinessHours["schedule"],
): Record<(typeof WEEK_DAYS)[number], DaySchedule> =>
  Object.fromEntries(
    WEEK_DAYS.map((name, day) => [name, schedule[day as keyof BusinessHours["schedule"]]]),
  ) as Record<(typeof WEEK_DAYS)[number], DaySchedule>;

const fromNamedSchedule = (
  named: Record<(typeof WEEK_DAYS)[number], DaySchedule>,
): BusinessHours["schedule"] => {
  const schedule = {} as BusinessHours["schedule"];
  WEEK_DAYS.forEach((name, day) => {
    schedule[day as keyof BusinessHours["schedule"]] = named[name];
  });
  return schedule;
};

/**
 * The stored hours with every day in the current format. A store that never
 * saved any takes bookings at any time: `enabled` false over the default week.
 */
export function storedBusinessHours(settings: StoreSettings): BusinessHours {
  const stored = settings.businessHours;
  if (!stored) {
    return { ...defaultBusinessHours, enabled: false, seasonalSchedules: [] } as BusinessHours;
  }
  const schedule = normalizeWeeklySchedule(stored.schedule);
  const seasonalSchedules: SeasonalBusinessHours[] = (stored.seasonalSchedules ?? []).map(
    (season) => ({
      ...season,
      schedule: normalizeWeeklySchedule(season.schedule),
    }),
  );
  return {
    enabled: stored.enabled,
    schedule,
    closurePeriods: stored.closurePeriods ?? [],
    seasonalSchedules,
  };
}

export const toBusinessHoursView = (settings: StoreSettings) => {
  const hours = storedBusinessHours(settings);
  return {
    enabled: hours.enabled,
    schedule: toNamedSchedule(hours.schedule),
    // As stored: a closure saved with hours before the modes existed keeps no
    // `timeMode`, so sending the list back keeps its prod behaviour
    // (isLegacyTimedClosure) instead of turning it into a new daily closure.
    closurePeriods: hours.closurePeriods,
    seasonalSchedules: (hours.seasonalSchedules ?? []).map((season) => ({
      id: season.id,
      name: season.name,
      startDate: season.startDate,
      endDate: season.endDate,
      schedule: toNamedSchedule(season.schedule),
    })),
  };
};

const storedDelivery = (settings: StoreSettings): DeliverySettings =>
  settings.delivery ?? defaultDeliverySettings("km");

export const toDeliveryView = (settings: StoreSettings) => {
  const delivery = storedDelivery(settings);
  const distanceUnit = getDistanceUnit(delivery);
  const pricePerDistanceUnit = toDecimal(getPricePerDistanceUnit(delivery));
  const inKm = distanceUnit === "km";
  return {
    enabled: delivery.enabled,
    mode: delivery.mode ?? "optional",
    multiLocationEnabled: delivery.multiLocationEnabled ?? false,
    perProductDeliveryModeEnabled: delivery.perProductDeliveryModeEnabled ?? false,
    distanceUnit,
    pricePerDistanceUnit,
    pricePerKm: inKm ? pricePerDistanceUnit : null,
    minimumFee: toDecimal(delivery.minimumFee),
    maximumDistance: delivery.maximumDistance,
    freeDistance: toDecimalOrNull(delivery.freeDistance),
    maximumDistanceKm: inKm ? delivery.maximumDistance : null,
    freeDeliveryThreshold: toDecimalOrNull(delivery.freeDeliveryThreshold),
    minimumOrderAmountForDelivery: toDecimalOrNull(delivery.minimumOrderAmountForDelivery),
    currency: normalizeCurrency(settings.currency),
  };
};

const storedTax = (settings: StoreSettings): TaxSettings => settings.tax ?? TAX_DEFAULTS;

export const toTaxesView = (settings: StoreSettings) => {
  const tax = storedTax(settings);
  return {
    enabled: tax.enabled,
    defaultRate: tax.defaultRate,
    displayMode: tax.displayMode,
    taxLabel: tax.taxLabel || null,
    taxNumber: tax.taxNumber || null,
  };
};

export const toPaymentInstructionsView = (settings: StoreSettings) => ({
  text: settings.paymentInstructions?.text || null,
  link: settings.paymentInstructions?.link || null,
});

const locationColumns = {
  id: storeLocations.id,
  name: storeLocations.name,
  address: storeLocations.address,
  city: storeLocations.city,
  postalCode: storeLocations.postalCode,
  country: storeLocations.country,
  latitude: storeLocations.latitude,
  longitude: storeLocations.longitude,
  isActive: storeLocations.isActive,
};
type LocationRow = { [K in keyof typeof locationColumns]: (typeof storeLocations.$inferSelect)[K] };

export const toLocationView = (row: LocationRow) => ({
  ...row,
  latitude: toNumber(row.latitude),
  longitude: toNumber(row.longitude),
});

const legalTextSummary = (text: string | null, includeText: boolean) => ({
  // As the storefront decides whether to show it: `<p>&nbsp;</p>` shows nothing.
  set: hasRichTextContent(text),
  length: text?.length ?? 0,
  ...(includeText ? { text } : {}),
});

/** The legal texts as settings.get shows them: a summary, or the full texts too. */
export const toLegalSummaryView = (row: StoreRow, includeTexts: boolean) => ({
  cgv: legalTextSummary(row.cgv, includeTexts),
  legalNotice: legalTextSummary(row.legalNotice, includeTexts),
  includeCgvInContract: row.includeCgvInContract,
  footerNote: settingsOf(row).footerNote ?? null,
  updatedAt: row.updatedAt,
  textsIncluded: includeTexts,
});

/** Everything the settings pages show, for one store. */
export async function getSettings(storeId: string, options: { includeLegalTexts?: boolean } = {}) {
  const [row] = await db.select(storeColumns).from(stores).where(eq(stores.id, storeId)).limit(1);
  if (!row) throw platformErrors.noStore();
  const locations = await db
    .select(locationColumns)
    .from(storeLocations)
    .where(eq(storeLocations.storeId, storeId))
    // As the delivery page lists them; a store above the limit shows its first ones.
    .orderBy(desc(storeLocations.isActive), asc(storeLocations.createdAt), asc(storeLocations.id))
    .limit(SETTINGS_LIMITS.locations * 2);
  const settings = settingsOf(row);
  return {
    row,
    store: toStoreInfoView(row),
    company: toCompanyView(settings),
    legal: toLegalSummaryView(row, options.includeLegalTexts === true),
    reservationRules: toReservationRulesView(settings),
    reservationList: toReservationListView(settings),
    businessHours: toBusinessHoursView(settings),
    delivery: toDeliveryView(settings),
    locations: locations.map(toLocationView),
    taxes: toTaxesView(settings),
    storefront: {
      slug: row.slug,
      tagline: row.tagline,
      locale: settings.locale ?? null,
      allowSearchIndexing: row.allowSearchIndexing,
      appearance: toAppearanceView(row),
    },
    payments: {
      stripeChargesEnabled: row.stripeChargesEnabled === true,
      processor: processorInUse(row),
      instructions: toPaymentInstructionsView(settings),
    },
  };
}

/** What opens the store's online payments, as the API names it. */
function processorInUse(row: StoreRow): ProcessorKey | "stripe_connect" | null {
  const collector = paymentCollectorOf(row);
  if (!collector) return null;
  return collector.kind === "processor" ? collector.processor : "stripe_connect";
}

// --- Writing helpers --------------------------------------------------------

/**
 * The section's effects, after the commit, for the store as the write locked
 * it: its slug may have changed since the request read it. An effect must
 * never fail a write that has committed.
 */
function emit(actor: SettingsActor, section: SettingsSection, slug: string) {
  try {
    actor.afterCommit({
      type: "store.settingsUpdated",
      store: { ...actor.store, slug },
      section,
    });
  } catch (error) {
    console.error("A settings effect failed after its commit:", error);
  }
}

/** The fields of `next` that differ from `current`, with both values. */
function diff<T extends Record<string, unknown>>(
  current: T,
  next: T,
  keys: readonly (keyof T)[],
): Record<string, SettingsChange> {
  const changes: Record<string, SettingsChange> = {};
  for (const key of keys) {
    if (JSON.stringify(current[key]) !== JSON.stringify(next[key])) {
      changes[key as string] = { from: current[key] ?? null, to: next[key] ?? null };
    }
  }
  return changes;
}

const describeChanges = (changes: Record<string, SettingsChange>) =>
  Object.entries(changes)
    .map(([key, { from, to }]) => `${key} ${JSON.stringify(from)} → ${JSON.stringify(to)}`)
    .join(", ");

/**
 * Asks before a settings change is written, under its lock. `presentation` is what a
 * person reads first, for a change a person approves.
 */
type SettingsConfirmStep = (
  preview: SettingsPreview,
  tx: Transaction,
  presentation?: ApprovalPresentation,
) => Promise<ConfirmationRefusal | null>;

/**
 * Runs a settings write under the store lock, then emits its section's
 * effects. `apply` reads the locked row
 * and returns what to write, with the preview to confirm when the change is
 * one customers see at checkout; a refused confirmation commits the new
 * preview's row (nothing else) and throws once the transaction is over.
 */
async function writeUnderLock<T>(
  actor: SettingsActor,
  section: SettingsSection,
  confirm: SettingsConfirmStep | undefined,
  apply: (
    row: StoreRow,
    tx: Transaction,
  ) => Promise<{
    preview?: SettingsPreview | null;
    presentation?: ApprovalPresentation;
    write: () => Promise<T>;
  }>,
): Promise<T> {
  let refusal: ConfirmationRefusal | null = null;
  let result: T | undefined;
  let slug = actor.store.slug;
  await db.transaction(async (tx) => {
    const row = await lockStore(tx, actor.storeId);
    slug = row.slug;
    const step = await apply(row, tx);
    if (confirm && step.preview && Object.keys(step.preview.changes).length > 0) {
      refusal = await confirm(step.preview, tx, step.presentation);
      if (refusal) return;
    }
    result = await step.write();
  });
  if (refusal) return raiseConfirmation(refusal);
  emit(actor, section, slug);
  return result as T;
}

const updateSettingsColumn = (tx: Transaction, storeId: string, settings: StoreSettings) =>
  tx.update(stores).set({ settings, updatedAt: new Date() }).where(eq(stores.id, storeId));

const hasField = (input: Record<string, unknown>) =>
  Object.values(input).some((value) => value !== undefined);

// --- Store info -------------------------------------------------------------

/** Name, description and contact details. Not in any billing snapshot: no mark. */
export async function updateStoreInfo(actor: SettingsActor, input: UpdateStoreInfoInput) {
  if (!hasField(input)) throw settingsErrors.nothingToUpdate();
  // Parsed and sanitised before the lock: the lock only covers the write.
  const description =
    input.description === undefined
      ? undefined
      : agentTextToStoredHtml("description", input.description);
  const row = await writeUnderLock(actor, "storeInfo", undefined, async (current, tx) => ({
    write: async () => {
      const values: Partial<typeof stores.$inferInsert> = { updatedAt: new Date() };
      if (input.name !== undefined) values.name = input.name;
      if (description !== undefined) values.description = description;
      if (input.email !== undefined) values.email = input.email;
      if (input.phone !== undefined) values.phone = input.phone;
      if (input.address !== undefined) values.address = input.address;
      if (input.latitude !== undefined)
        values.latitude = input.latitude === null ? null : String(input.latitude);
      if (input.longitude !== undefined)
        values.longitude = input.longitude === null ? null : String(input.longitude);
      await tx.update(stores).set(values).where(eq(stores.id, actor.storeId));
      return {
        ...current,
        ...values,
        latitude: values.latitude !== undefined ? values.latitude : current.latitude,
        longitude: values.longitude !== undefined ? values.longitude : current.longitude,
      } as StoreRow;
    },
  }));
  return { row, store: toStoreInfoView(row) };
}

// --- Company ----------------------------------------------------------------

/**
 * Country, time zone, currency and billing address. All four are in the
 * store's billing snapshot, so the store is marked; a new currency also
 * reaches the reservations with no frozen currency of their own, so it marks
 * them all (louez-billing contract Q4). A new time zone changes no price: the
 * reservations keep the one they were priced in. A new country, time zone or
 * currency changes what customers see and pay: confirmed with a preview.
 */
export async function updateCompany(
  actor: SettingsActor,
  input: UpdateCompanyInput,
  options: { confirm?: SettingsConfirmStep } = {},
) {
  if (!hasField(input)) throw settingsErrors.nothingToUpdate();
  const settings = await writeUnderLock(actor, "company", options.confirm, async (row, tx) => {
    const current = settingsOf(row);
    // What the instance does not offer stays only as it is, never as a new choice.
    assertStoreRegion(input, current);
    const billingCountry =
      input.billingAddress?.sameAsStore === false ? input.billingAddress.country : null;
    assertStoreRegion({ country: billingCountry }, { country: current.billingAddress?.country });
    const next: StoreSettings = { ...current };
    if (input.country !== undefined) next.country = input.country;
    if (input.country !== undefined || input.timezone !== undefined) {
      if (!next.country) throw timezoneErrors.countryRequired();
      next.timezone = chooseStoreTimezone({
        country: next.country,
        asked: input.timezone,
        current: current.timezone,
      });
      // Sent, even unchanged, the zone is the store's choice; a default one stays to confirm.
      if (input.timezone !== undefined) next.timezoneConfirmed = true;
      else if (next.timezone !== current.timezone) delete next.timezoneConfirmed;
    }
    if (input.currency !== undefined) next.currency = input.currency;
    if (input.billingAddress !== undefined) {
      const billing = input.billingAddress;
      next.billingAddress = billing.sameAsStore
        ? { useSameAsStore: true }
        : {
            useSameAsStore: false,
            address: billing.address || undefined,
            city: billing.city || undefined,
            postalCode: billing.postalCode || undefined,
            country: billing.country,
          };
    }
    const changes = diff(
      { country: current.country, timezone: current.timezone, currency: current.currency },
      { country: next.country, timezone: next.timezone, currency: next.currency },
      ["country", "timezone", "currency"],
    );
    const notes = [
      changes.currency &&
        "Prices, deposits and payments of new reservations use the new currency.",
      changes.timezone &&
        `Opening hours stay the same on the store's clock, the upcoming reservations (${await countUpcomingReservations(tx, actor.storeId)}) keep their real moment and show in the new time zone, and no existing price changes.`,
    ].filter(Boolean);
    return {
      preview: {
        summary: [`Change the store's ${describeChanges(changes)}.`, ...notes].join(" "),
        changes,
      },
      write: async () => {
        if (changes.timezone) await keepReservationPrices(tx, actor.storeId, current.timezone);
        await updateSettingsColumn(tx, actor.storeId, next);
        await markStore(tx, actor.storeId);
        if (normalizeCurrency(next.currency) !== normalizeCurrency(current.currency)) {
          await markStoreReservations(tx, actor.storeId);
        }
        return next;
      },
    };
  });
  return toCompanyView(settings);
}

// --- Legal texts ------------------------------------------------------------

/** Terms, legal notice and footer note. Text only: no mark, no confirmation. */
export async function updateLegal(actor: SettingsActor, input: UpdateLegalInput) {
  if (!hasField(input)) throw settingsErrors.nothingToUpdate();
  // Parsed and sanitised before the lock: the lock only covers the write.
  const cgv = input.cgv === undefined ? undefined : agentTextToStoredHtml("terms", input.cgv);
  const legalNotice =
    input.legalNotice === undefined
      ? undefined
      : agentTextToStoredHtml("legal notice", input.legalNotice);
  const row = await writeUnderLock(actor, "legal", undefined, async (current, tx) => ({
    write: async () => {
      const values: Partial<typeof stores.$inferInsert> = { updatedAt: new Date() };
      if (cgv !== undefined) values.cgv = cgv;
      if (legalNotice !== undefined) values.legalNotice = legalNotice;
      if (input.includeCgvInContract !== undefined) {
        values.includeCgvInContract = input.includeCgvInContract;
      }
      let settings = current.settings;
      if (input.footerNote !== undefined) {
        settings = { ...settingsOf(current), footerNote: input.footerNote || null };
        values.settings = settings;
      }
      await tx.update(stores).set(values).where(eq(stores.id, actor.storeId));
      return { ...current, ...values, settings } as StoreRow;
    },
  }));
  return toLegalView(row);
}

// --- Reservation rules ------------------------------------------------------

/** Rules customers see at checkout: what they pay now, and how they book. */
const CHECKOUT_RULES = ["reservationMode", "onlinePaymentDepositPercentage"] as const;

/**
 * Booking mode, durations, notice, buffers, extensions and the deposit
 * return deadline. Payment mode needs Stripe: the dashboard refuses the
 * switch without it, and so does the API. A change of mode or of the share
 * paid online is confirmed with a preview.
 */
export async function updateReservationRules(
  actor: SettingsActor,
  input: UpdateReservationRulesInput,
  options: { confirm?: SettingsConfirmStep } = {},
) {
  if (!hasField(input)) throw settingsErrors.nothingToUpdate();
  const rules = await writeUnderLock(
    actor,
    "reservationRules",
    options.confirm,
    async (row, tx) => {
      const settings = settingsOf(row);
      const current = toReservationRulesView(settings);
      const next: ReservationRules = { ...current };
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) (next as Record<string, unknown>)[key] = value;
      }
      if (next.maxRentalMinutes !== null && next.minRentalMinutes > next.maxRentalMinutes) {
        throw settingsErrors.rangeInvalid(
          "The shortest rental (minRentalMinutes) is longer than the longest one (maxRentalMinutes).",
        );
      }
      if (
        next.reservationMode === "payment" &&
        current.reservationMode !== "payment" &&
        !canTakeOnlinePayments(row)
      ) {
        throw settingsErrors.stripeRequired();
      }
      const changes = diff(current, next, CHECKOUT_RULES);
      return {
        preview: {
          summary:
            `Change how customers book: ${describeChanges(changes)}.` +
            (changes.reservationMode
              ? next.reservationMode === "payment"
                ? " New bookings are paid online at checkout."
                : " New bookings become requests the store accepts or declines; nothing is paid at checkout."
              : ""),
          changes,
        },
        write: async () => {
          await updateSettingsColumn(tx, actor.storeId, { ...settings, ...next });
          // What a unit holds changes with these: the inbox dates the unit
          // conflicts they make from now.
          const rulesChanged =
            next.turnoverBufferMinutes !== current.turnoverBufferMinutes ||
            next.pendingBlocksAvailability !== current.pendingBlocksAvailability;
          // The deposits a new deadline makes overdue count from now in the inbox.
          const deadlineChanged =
            next.depositReturnDeadlineDays !== current.depositReturnDeadlineDays;
          if (rulesChanged || deadlineChanged) {
            const now = new Date();
            await tx
              .update(stores)
              .set({
                ...(rulesChanged ? { availabilityRulesChangedAt: now } : {}),
                ...(deadlineChanged ? { depositReturnDeadlineChangedAt: now } : {}),
              })
              .where(eq(stores.id, actor.storeId));
          }
          return next;
        },
      };
    },
  );
  return rules;
}

// --- Payment instructions ---------------------------------------------------

/**
 * How customers pay outside online payment. It says where their money goes: an agent
 * misled into changing it would send it elsewhere, so a person approves any change an
 * agent makes, with the text and the link as customers will read them.
 */
export async function updatePaymentInstructions(
  actor: SettingsActor,
  input: UpdatePaymentInstructionsInput,
  options: { confirm?: SettingsConfirmStep } = {},
) {
  if (!hasField(input)) throw settingsErrors.nothingToUpdate();
  return writeUnderLock(actor, "paymentInstructions", options.confirm, async (row, tx) => {
    const settings = settingsOf(row);
    const current = toPaymentInstructionsView(settings);
    const next = {
      text: input.text === undefined ? current.text : input.text || null,
      link: input.link === undefined ? current.link : input.link || null,
    };
    return {
      preview: {
        summary: `Change how customers of "${row.name}" are told to pay it. They read it on their booking and by e-mail while something is left to pay.`,
        changes: diff(current, next, ["text", "link"]),
      },
      presentation: paymentInstructionsPresentation(next),
      write: async () => {
        await updateSettingsColumn(tx, actor.storeId, { ...settings, paymentInstructions: next });
        return next;
      },
    };
  });
}

// --- Business hours ---------------------------------------------------------

/** Weekly hours and closures. Only what customers may book changes: no confirmation. */
export async function updateBusinessHours(actor: SettingsActor, input: UpdateBusinessHoursInput) {
  if (!hasField(input)) throw settingsErrors.nothingToUpdate();
  const settings = await writeUnderLock(actor, "businessHours", undefined, async (row, tx) => {
    const current = settingsOf(row);
    const hours = storedBusinessHours(current);
    const next: BusinessHours = {
      enabled: input.enabled ?? hours.enabled,
      schedule: { ...hours.schedule },
      closurePeriods: hours.closurePeriods,
      seasonalSchedules: hours.seasonalSchedules ?? [],
    };
    WEEK_DAYS.forEach((name, day) => {
      const value = input.schedule?.[name];
      if (value) next.schedule[day as keyof BusinessHours["schedule"]] = value;
    });
    if (input.closurePeriods !== undefined) {
      // A closure with hours and no mode is daily, as the contract says. Only
      // an old one, sent back unchanged under its id, keeps having no mode
      // (and prod's rules for it).
      const legacyIds = new Set(
        (hours.closurePeriods ?? [])
          .filter((period) => period.id && period.startTime && period.endTime && !period.timeMode)
          .map((period) => period.id),
      );
      next.closurePeriods = input.closurePeriods.map((period) => ({
        ...period,
        id: period.id ?? nanoid(),
        ...(period.startTime &&
        period.endTime &&
        !period.timeMode &&
        !(period.id && legacyIds.has(period.id))
          ? { timeMode: "daily" as const }
          : {}),
      }));
    }
    if (input.seasonalSchedules !== undefined) {
      next.seasonalSchedules = input.seasonalSchedules.map((season) => ({
        id: season.id ?? nanoid(),
        name: season.name,
        startDate: season.startDate,
        endDate: season.endDate,
        schedule: fromNamedSchedule(season.schedule),
      }));
    }
    return {
      write: async () => {
        const saved = { ...current, businessHours: next };
        await updateSettingsColumn(tx, actor.storeId, saved);
        return saved;
      },
    };
  });
  return toBusinessHoursView(settings);
}

// --- Delivery and pickup points ---------------------------------------------

const DELIVERY_KEYS = [
  "enabled",
  "mode",
  "multiLocationEnabled",
  "perProductDeliveryModeEnabled",
  "distanceUnit",
  "pricePerDistanceUnit",
  "freeDistance",
  "minimumFee",
  "maximumDistance",
  "freeDeliveryThreshold",
  "minimumOrderAmountForDelivery",
] as const satisfies readonly (keyof DeliverySettings | keyof DistanceTerms)[];

const parseMoney = (value: string | null) => (value === null ? null : Number(value));

const distanceTermsOf = (delivery: DeliverySettings): DistanceTerms => ({
  distanceUnit: getDistanceUnit(delivery),
  pricePerDistanceUnit: getPricePerDistanceUnit(delivery),
  maximumDistance: delivery.maximumDistance,
  freeDistance: delivery.freeDistance ?? null,
});

/**
 * The store's unit, price per unit, farthest and free distances after the write.
 * Louez never converts them on its own: another unit comes with its values.
 * The fields named after the kilometre only speak for a store in kilometres.
 */
const nextDistanceTerms = (current: DistanceTerms, input: UpdateDeliveryInput): DistanceTerms => {
  const distanceUnit = input.distanceUnit ?? current.distanceUnit;
  const kmFields = (["pricePerKm", "maximumDistanceKm"] as const).filter(
    (field) => input[field] !== undefined,
  );
  if (distanceUnit !== "km" && kmFields.length > 0) {
    throw settingsErrors.distanceUnitMismatch(distanceUnit, kmFields);
  }
  if (input.pricePerDistanceUnit !== undefined && input.pricePerKm !== undefined) {
    throw settingsErrors.rangeInvalid("Send pricePerDistanceUnit or pricePerKm, not both.");
  }
  if (input.maximumDistance !== undefined && input.maximumDistanceKm !== undefined) {
    throw settingsErrors.rangeInvalid("Send maximumDistance or maximumDistanceKm, not both.");
  }
  const price = input.pricePerDistanceUnit ?? input.pricePerKm;
  const maximumDistance =
    input.maximumDistance !== undefined ? input.maximumDistance : input.maximumDistanceKm;
  if (
    distanceUnit !== current.distanceUnit &&
    (price === undefined ||
      (maximumDistance === undefined && current.maximumDistance !== null) ||
      (input.freeDistance === undefined && current.freeDistance !== null))
  ) {
    throw settingsErrors.distanceTermsRequired(distanceUnit);
  }
  return {
    distanceUnit,
    pricePerDistanceUnit: price === undefined ? current.pricePerDistanceUnit : Number(price),
    maximumDistance: maximumDistance === undefined ? current.maximumDistance : maximumDistance,
    // 0 offers nothing: kept as null, whoever writes it.
    freeDistance:
      input.freeDistance === undefined
        ? current.freeDistance
        : parseMoney(input.freeDistance) || null,
  };
};

/**
 * Delivery to the customer's address: its mode and fees. Every field is a
 * fee or an option of the checkout, so a change is confirmed with a preview.
 * Delivery is measured from the store, so it needs the store's coordinates.
 */
export async function updateDelivery(
  actor: SettingsActor,
  input: UpdateDeliveryInput,
  options: { confirm?: SettingsConfirmStep } = {},
) {
  if (!hasField(input)) throw settingsErrors.nothingToUpdate();
  const settings = await writeUnderLock(actor, "delivery", options.confirm, async (row, tx) => {
    const settings = settingsOf(row);
    const stored = storedDelivery(settings);
    const current: DeliverySettings = {
      ...stored,
      mode: stored.mode ?? "optional",
      multiLocationEnabled: stored.multiLocationEnabled ?? false,
      perProductDeliveryModeEnabled: stored.perProductDeliveryModeEnabled ?? false,
      minimumOrderAmountForDelivery: stored.minimumOrderAmountForDelivery ?? null,
    };
    const currentTerms = distanceTermsOf(current);
    const nextTerms = nextDistanceTerms(currentTerms, input);
    const next: DeliverySettings = {
      enabled: input.enabled ?? current.enabled,
      multiLocationEnabled: input.multiLocationEnabled ?? current.multiLocationEnabled,
      perProductDeliveryModeEnabled:
        input.perProductDeliveryModeEnabled ?? current.perProductDeliveryModeEnabled,
      mode: input.mode ?? current.mode,
      ...toDistanceRate(nextTerms.distanceUnit, nextTerms.pricePerDistanceUnit),
      freeDistance: nextTerms.freeDistance,
      minimumFee: input.minimumFee !== undefined ? Number(input.minimumFee) : current.minimumFee,
      maximumDistance: nextTerms.maximumDistance,
      freeDeliveryThreshold:
        input.freeDeliveryThreshold !== undefined
          ? parseMoney(input.freeDeliveryThreshold)
          : current.freeDeliveryThreshold,
      minimumOrderAmountForDelivery:
        input.minimumOrderAmountForDelivery !== undefined
          ? parseMoney(input.minimumOrderAmountForDelivery)
          : current.minimumOrderAmountForDelivery,
    };
    if (next.enabled && (!row.latitude || !row.longitude)) {
      throw settingsErrors.coordinatesRequired();
    }
    const changes = diff<Record<string, unknown>>(
      { ...current, ...currentTerms },
      { ...next, ...nextTerms },
      DELIVERY_KEYS,
    );
    return {
      preview: {
        summary: `Change the delivery customers are offered at checkout (${normalizeCurrency(settings.currency)}, distances in ${nextTerms.distanceUnit}): ${describeChanges(changes)}.`,
        changes,
      },
      write: async () => {
        const saved = { ...settings, delivery: next };
        await updateSettingsColumn(tx, actor.storeId, saved);
        return saved;
      },
    };
  });
  return toDeliveryView(settings);
}

async function lockedLocation(tx: Transaction, storeId: string, id: string) {
  const [row] = await tx
    .select(locationColumns)
    .from(storeLocations)
    .where(and(eq(storeLocations.id, id), eq(storeLocations.storeId, storeId)))
    .limit(1);
  if (!row) throw settingsErrors.locationNotFound(id);
  return row;
}

const coordinate = (value: number | null | undefined) =>
  value === undefined ? undefined : value === null ? null : String(value);

/** A new pickup and return point. A store has `SETTINGS_LIMITS.locations` at most. */
export async function createLocation(actor: SettingsActor, input: CreateLocationInput) {
  const location = await writeUnderLock(actor, "locations", undefined, async (row, tx) => {
    const [{ total }] = await tx
      .select({ total: count() })
      .from(storeLocations)
      .where(eq(storeLocations.storeId, actor.storeId));
    if (total >= SETTINGS_LIMITS.locations) {
      throw settingsErrors.locationLimit(SETTINGS_LIMITS.locations);
    }
    return {
      write: async () => {
        const id = nanoid();
        await tx.insert(storeLocations).values({
          id,
          storeId: actor.storeId,
          name: input.name,
          address: input.address,
          city: input.city || null,
          postalCode: input.postalCode || null,
          country: input.country || settingsOf(row).country || "FR",
          latitude: coordinate(input.latitude) ?? null,
          longitude: coordinate(input.longitude) ?? null,
        });
        return lockedLocation(tx, actor.storeId, id);
      },
    };
  });
  return toLocationView(location);
}

/** Changes a pickup point. Fields left out stay as they are; null clears. */
export async function updateLocation(actor: SettingsActor, input: UpdateLocationInput) {
  const { id, ...fields } = input;
  if (!hasField(fields)) throw settingsErrors.nothingToUpdate();
  const location = await writeUnderLock(actor, "locations", undefined, async (_row, tx) => {
    await lockedLocation(tx, actor.storeId, id);
    return {
      write: async () => {
        const values: Partial<typeof storeLocations.$inferInsert> = { updatedAt: new Date() };
        if (fields.name !== undefined) values.name = fields.name;
        if (fields.address !== undefined) values.address = fields.address;
        if (fields.city !== undefined) values.city = fields.city || null;
        if (fields.postalCode !== undefined) values.postalCode = fields.postalCode || null;
        if (fields.country !== undefined) values.country = fields.country || null;
        if (fields.latitude !== undefined) values.latitude = coordinate(fields.latitude);
        if (fields.longitude !== undefined) values.longitude = coordinate(fields.longitude);
        await tx
          .update(storeLocations)
          .set(values)
          .where(and(eq(storeLocations.id, id), eq(storeLocations.storeId, actor.storeId)));
        return lockedLocation(tx, actor.storeId, id);
      },
    };
  });
  return toLocationView(location);
}

/** Shows or hides a pickup point at checkout; reservations that used it keep it. */
export async function setLocationActive(
  actor: SettingsActor,
  input: { id: string; isActive: boolean },
) {
  const location = await writeUnderLock(actor, "locations", undefined, async (_row, tx) => {
    await lockedLocation(tx, actor.storeId, input.id);
    return {
      write: async () => {
        await tx
          .update(storeLocations)
          .set({ isActive: input.isActive, updatedAt: new Date() })
          .where(and(eq(storeLocations.id, input.id), eq(storeLocations.storeId, actor.storeId)));
        return lockedLocation(tx, actor.storeId, input.id);
      },
    };
  });
  return toLocationView(location);
}

// --- Reservation list -------------------------------------------------------

/**
 * The columns the dashboard's reservations table shows by default, and their
 * order, for everyone in the store. No customer sees it: no confirmation, no
 * billing mark. Under the store's lock, only `settings.reservationList` is
 * written (`JSON_SET`): every other key stays exactly as stored.
 */
export async function updateReservationList(
  actor: SettingsActor,
  input: UpdateReservationListInput,
) {
  const reservationList = { columns: completeReservationListColumns(input.columns) };
  await writeUnderLock(actor, "reservationList", undefined, async (_row, tx) => ({
    write: async () => {
      await tx
        .update(stores)
        .set({
          settings: sql`JSON_SET(COALESCE(${stores.settings}, JSON_OBJECT()), '$.reservationList', CAST(${JSON.stringify(reservationList)} AS JSON))`,
          updatedAt: new Date(),
        })
        .where(eq(stores.id, actor.storeId));
    },
  }));
  return normalizeReservationListSettings(reservationList);
}

// --- Taxes ------------------------------------------------------------------

const TAX_KEYS = ["enabled", "defaultRate", "displayMode", "taxLabel", "taxNumber"] as const;

/**
 * Tax rate, display mode and the store's tax number. The billing snapshot
 * total of a reservation the dashboard wrote follows the store's tax
 * settings (contract Q6), so a change of the rate that applies marks every
 * reservation of the store. Prices customers see change: confirmed with a
 * preview.
 */
export async function updateTaxes(
  actor: SettingsActor,
  input: UpdateTaxesInput,
  options: { confirm?: SettingsConfirmStep } = {},
) {
  if (!hasField(input)) throw settingsErrors.nothingToUpdate();
  const settings = await writeUnderLock(actor, "taxes", options.confirm, async (row, tx) => {
    const settings = settingsOf(row);
    const stored = storedTax(settings);
    const current: TaxSettings = {
      ...stored,
      taxLabel: stored.taxLabel || undefined,
      taxNumber: stored.taxNumber || undefined,
    };
    const next: TaxSettings = {
      enabled: input.enabled ?? current.enabled,
      defaultRate: input.defaultRate ?? current.defaultRate,
      displayMode: input.displayMode ?? current.displayMode,
      taxLabel: input.taxLabel === undefined ? current.taxLabel : input.taxLabel || undefined,
      taxNumber: input.taxNumber === undefined ? current.taxNumber : input.taxNumber || undefined,
    };
    const changes = diff(
      current as unknown as Record<string, unknown>,
      next as unknown as Record<string, unknown>,
      TAX_KEYS,
    );
    return {
      preview: {
        summary: `Change the store's taxes: ${describeChanges(changes)}. Prices customers see at checkout follow the new settings.`,
        changes,
      },
      write: async () => {
        const saved = { ...settings, tax: next };
        await updateSettingsColumn(tx, actor.storeId, saved);
        if (beforeTaxRateBps(stored) !== beforeTaxRateBps(next)) {
          await markStoreReservations(tx, actor.storeId);
        }
        return saved;
      },
    };
  });
  return toTaxesView(settings);
}
