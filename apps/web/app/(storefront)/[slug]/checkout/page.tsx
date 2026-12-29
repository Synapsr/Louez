import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";

import {
  getCustomerFieldValues,
  listCustomerFieldDefinitions,
} from "@louez/api/services/customer-fields";
import { env as authEnv } from "@louez/auth/env";
import { db, promoCodes, storeLocations, storePartners } from "@louez/db";
import { checkoutPerkView, findCheckoutPartner } from "@louez/api/services/partners";
import {
  listAskedProfileFields,
  pickCustomerProfileValues,
  resolveCustomerProfileSettings,
} from "@louez/validations";

import type { CustomerProfileFormValues } from "@/components/storefront/customer-fields/customer-fields.types";
import {
  EMPTY_CUSTOMER_PROFILE_FORM_VALUES,
  toCustomerProfileFormValues,
} from "@/components/storefront/customer-fields/util.customer-profile-fields";
import { PageTracker } from "@/components/storefront/page-tracker";
import { StorefrontPageRefresh } from "@/components/storefront/ui/storefront-page-refresh";
import { StorefrontSection } from "@/components/storefront/ui/storefront-section";
import { isAdvisorReachableForStore } from "@/lib/ai/advisor/eligibility";
import { demoCheckoutCustomer } from "@/lib/demo/demo-checkout";
import { DEMO_VERTICALS, isDemoVerticalKey } from "@/lib/demo/verticals";
import { resolveTulipIntegrationForStore } from "@/lib/integrations/tulip/state";
import { getEffectiveReservationMode } from "@/lib/reservation-mode";
import { generateStoreMetadata } from "@/lib/seo";
import { getStoreBySlug, type StorefrontStore } from "@/lib/storefront/get-store-by-slug";
import { getStorePlaceSummary } from "@/lib/storefront/home.queries";
import { getStorefrontTestMode } from "@/lib/test-reservations/storefront-test-mode";
import { PARTNER_COOKIE, readPartnerCookie } from "@/lib/partners/partner-cookie";
import { resolveStoreHomeSections } from "@/lib/utils/util.store-home-sections";
import { getMaxRentalMinutes, getMinRentalMinutes } from "@louez/utils";

import { getCustomerSession } from "../account/actions";
import { CheckoutForm } from "./checkout-form";
import type { CheckoutLinkPartner, CheckoutLocationOption } from "./checkout.types";
import { toCheckoutInitialCustomer } from "./util.checkout-customer";
import { resolveCheckoutGoogleRating } from "./util.checkout-reassurance";

interface CheckoutPageProps {
  params: Promise<{ slug: string }>;
}

// Private page data is cached only in this browser for thirty seconds.
export const unstable_dynamicStaleTime = 30;

const toNumber = (value: string | null): number | null => (value ? parseFloat(value) : null);

const getCheckoutLocations = async (store: StorefrontStore): Promise<CheckoutLocationOption[]> => {
  if (!store.settings?.delivery?.multiLocationEnabled) {
    return [];
  }

  const additionalLocations = await db.query.storeLocations.findMany({
    where: and(eq(storeLocations.storeId, store.id), eq(storeLocations.isActive, true)),
    orderBy: (locations, { asc }) => [asc(locations.createdAt)],
  });

  return [
    {
      id: null,
      name: store.name,
      address: store.address,
      city: null,
      postalCode: null,
      country: store.settings?.country ?? "FR",
      latitude: toNumber(store.latitude),
      longitude: toNumber(store.longitude),
    },
    ...additionalLocations.map((location) => ({
      id: location.id,
      name: location.name,
      address: location.address,
      city: location.city,
      postalCode: location.postalCode,
      country: location.country,
      latitude: toNumber(location.latitude),
      longitude: toNumber(location.longitude),
    })),
  ];
};

/** True when at least one promo code can currently be applied. */
const hasActivePromoCodes = async (storeId: string): Promise<boolean> => {
  const now = new Date();
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(promoCodes)
    .where(
      and(
        eq(promoCodes.storeId, storeId),
        eq(promoCodes.isActive, true),
        or(isNull(promoCodes.startsAt), lt(promoCodes.startsAt, now)),
        or(isNull(promoCodes.expiresAt), gt(promoCodes.expiresAt, now)),
        or(
          isNull(promoCodes.maxUsageCount),
          sql`${promoCodes.currentUsageCount} < ${promoCodes.maxUsageCount}`,
        ),
      ),
    );
  return (row?.count ?? 0) > 0;
};

const NO_CUSTOMER_FIELD_VALUES: Record<string, string> = {};

/**
 * The signed-in customer's values for the custom fields a checkout may ask,
 * to prefill them. Only ever read from the session: typing someone's e-mail
 * must never reveal their ID number.
 */
const getSavedCustomerFieldValues = async (
  storeId: string,
  customerId: string,
): Promise<Record<string, string>> => {
  const definitions = await listCustomerFieldDefinitions(storeId, {
    activeOnly: true,
    scope: "customer",
  });
  const askedIds = new Set(
    definitions
      .filter((definition) => definition.collectMode !== "never")
      .map((definition) => definition.id),
  );
  if (askedIds.size === 0) return NO_CUSTOMER_FIELD_VALUES;

  const values = await getCustomerFieldValues(storeId, customerId);
  return Object.fromEntries(
    Object.entries(values).filter(([id, value]) => askedIds.has(id) && value),
  );
};

/**
 * The signed-in customer's native values (birth date, source, links) for the
 * ones a checkout may ask, to prefill them. Same rule as above: session only.
 */
const getSavedCustomerProfileValues = (
  store: StorefrontStore,
  customer: Parameters<typeof pickCustomerProfileValues>[0],
): CustomerProfileFormValues => {
  const asked = listAskedProfileFields(
    resolveCustomerProfileSettings(store.settings?.customerProfile),
  );
  return asked.length > 0
    ? toCustomerProfileFormValues(pickCustomerProfileValues(customer, asked))
    : EMPTY_CUSTOMER_PROFILE_FORM_VALUES;
};

export async function generateMetadata({ params }: CheckoutPageProps): Promise<Metadata> {
  const { slug } = await params;
  const [store, t] = await Promise.all([
    getStoreBySlug(slug),
    getTranslations("storefront.checkout"),
  ]);

  if (!store) {
    return { title: t("title") };
  }

  return generateStoreMetadata(store, {
    title: `${t("title")} - ${store.name}`,
    noIndex: true,
  });
}

/** True when the store has an active partner: the checkout offers a partner code field. */
const hasActivePartners = async (storeId: string): Promise<boolean> => {
  const [row] = await db
    .select({ id: storePartners.id })
    .from(storePartners)
    .where(and(eq(storePartners.storeId, storeId), isNull(storePartners.archivedAt)))
    .limit(1);
  return Boolean(row);
};

/**
 * The partner whose link brought the visitor, within the store's window
 * (Liens partenaires): only what the customer sees of its perk. Neither its
 * name nor the perk's promo code reaches the page; the server applies the
 * perk at booking.
 */
const getLinkPartner = async (store: StorefrontStore): Promise<CheckoutLinkPartner | null> => {
  const link = readPartnerCookie(
    (await cookies()).get(PARTNER_COOKIE)?.value,
    store.slug,
    authEnv.AUTH_SECRET,
  );
  if (!link) return null;
  const partner = await findCheckoutPartner({ storeId: store.id, ...link });
  return partner ? { perk: checkoutPerkView(partner.perk) } : null;
};

const CheckoutPage = async ({ params }: CheckoutPageProps) => {
  const { slug } = await params;
  const store = await getStoreBySlug(slug);

  if (!store) {
    notFound();
  }

  const sections = resolveStoreHomeSections(store.theme);
  const [
    tulip,
    locations,
    activePromoCodes,
    advisorReachable,
    signedInSession,
    testMode,
    activePartners,
    linkPartner,
    place,
  ] = await Promise.all([
    resolveTulipIntegrationForStore(store.id),
    getCheckoutLocations(store),
    hasActivePromoCodes(store.id),
    isAdvisorReachableForStore(store),
    getCustomerSession(slug),
    getStorefrontTestMode(store.id),
    hasActivePartners(store.id),
    getLinkPartner(store),
    sections.reviews
      ? getStorePlaceSummary(store.reviewBoosterSettings ?? null)
      : Promise.resolve(null),
  ]);
  const googleRating = resolveCheckoutGoogleRating({
    reviewsEnabled: sections.reviews,
    rating: place?.rating ?? null,
    reviewCount: place?.reviewCount ?? null,
  });
  // A test checkout books for the owner (lib/test-reservations): no customer's
  // values on file prefill it.
  const session = testMode ? null : signedInSession;
  const [testFirstName = "", ...testLastName] = (testMode?.ownerName ?? "").trim().split(/\s+/);

  const tulipMode = tulip.settings.enabled ? tulip.settings.publicMode : "no_public";
  const savedCustomerFieldValues = session
    ? await getSavedCustomerFieldValues(store.id, session.customerId)
    : NO_CUSTOMER_FIELD_VALUES;
  const savedCustomerProfileValues = session
    ? getSavedCustomerProfileValues(store, session.customer)
    : EMPTY_CUSTOMER_PROFILE_FORM_VALUES;

  return (
    <>
      <StorefrontPageRefresh renderedAt={Date.now()} />
      <PageTracker page="checkout" />
      <StorefrontSection spacing="tight">
        <CheckoutForm
          storeSlug={slug}
          storeId={store.id}
          pricingMode="day"
          reservationMode={getEffectiveReservationMode(store)}
          // Decision 12: Tulip needs the customer identity, so the address stays required.
          requireCustomerAddress
          taxSettings={store.settings?.tax}
          cancellationPolicy={store.settings?.cancellationPolicy}
          googleRating={googleRating}
          depositPercentage={store.settings?.onlinePaymentDepositPercentage ?? 100}
          deliverySettings={store.settings?.delivery}
          storeAddress={store.address}
          storeLatitude={toNumber(store.latitude)}
          storeLongitude={toNumber(store.longitude)}
          storeName={store.name}
          storeEmail={store.email}
          storePhone={store.phone}
          storeCountry={store.settings?.country ?? "FR"}
          locations={locations}
          tulipInsurance={{
            enabled: tulip.settings.enabled && tulipMode !== "no_public",
            mode: tulipMode,
          }}
          hasActivePromoCodes={activePromoCodes}
          // A test checkout credits no partner (lib/test-reservations).
          linkPartner={testMode ? null : linkPartner}
          acceptsPartnerCode={!testMode && activePartners}
          advisorMode={advisorReachable ? (store.aiAdvisorSettings?.mode ?? null) : null}
          businessHours={store.settings?.businessHours}
          advanceNoticeMinutes={store.settings?.advanceNoticeMinutes ?? 0}
          minRentalMinutes={getMinRentalMinutes(store.settings)}
          maxRentalMinutes={getMaxRentalMinutes(store.settings)}
          timezone={store.settings?.timezone}
          initialCustomer={
            session
              ? toCheckoutInitialCustomer(session.customer)
              : // A demo store (lib/demo): the visitor books as its invented customer.
                store.demoVertical
                ? { ...demoCheckoutCustomer }
                : null
          }
          initialCustomerFieldValues={savedCustomerFieldValues}
          initialCustomerProfileValues={savedCustomerProfileValues}
          demoAddresses={
            isDemoVerticalKey(store.demoVertical)
              ? DEMO_VERTICALS[store.demoVertical].deliveryAddresses
              : null
          }
          testMode={
            testMode
              ? {
                  email: testMode.ownerEmail,
                  firstName: testFirstName,
                  lastName: testLastName.join(" "),
                }
              : null
          }
        />
      </StorefrontSection>
    </>
  );
};

export default CheckoutPage;
