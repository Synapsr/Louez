import dynamic from 'next/dynamic';
import { redirect } from 'next/navigation';

import { subDays } from 'date-fns';
import { and, eq, exists, gte, inArray, or } from 'drizzle-orm';
import { getTranslations } from 'next-intl/server';

import {
  db,
  excludeTestCustomers,
  excludeTestReservations,
  getBlockingReservationStatuses,
  getEffectiveProductQuantities,
} from '@louez/db';
import {
  customers,
  products,
  reservationItems,
  reservations,
  storeLocations,
} from '@louez/db';

import { buildSeasonalPricingConfigs } from '@louez/api/services/catalogue-line-pricing';
import { ACTIVE_RETURNS, splitByReturns } from '@louez/api/services';

import { getDashboardTulipInsuranceModeFromSettings } from '@/lib/integrations/tulip/settings';
import { resolveTulipIntegrationForStore } from '@/lib/integrations/tulip/state';
import { resolveDashboardCreationSource } from '@/lib/openreplay/events';
import { reservationCurrency } from '@/lib/reservations/payment-billing-facts';
import { getCurrentStore } from '@/lib/store-context';
import { getCurrentDowntimeUnitIds } from '@/lib/utils/unit-current-downtime';

import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from '@louez/ui/components/page-header';

import { NewReservationFormBoundary } from './new-reservation-form-boundary';

// Development only: the page's states, forced from its header
// (components/dev/new-reservation-scenario-picker.tsx). The condition is
// folded at build time, so the picker never reaches production.
const NewReservationScenarioPicker =
  process.env.NODE_ENV === 'development'
    ? dynamic(() =>
        import('@/components/dev/new-reservation-scenario-picker').then(
          (loaded) => loaded.NewReservationScenarioPicker,
        ),
      )
    : null;

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

async function getCustomers(storeId: string) {
  return db.query.customers.findMany({
    // A test customer is never offered for a real booking.
    where: and(eq(customers.storeId, storeId), excludeTestCustomers()),
    orderBy: (customers, { desc }) => [desc(customers.createdAt)],
  });
}

async function getProductsWithTiers(storeId: string) {
  // Fetch products with their pricing tiers and seasonal pricings
  const result = await db.query.products.findMany({
    where: and(eq(products.storeId, storeId), eq(products.status, 'active')),
    // Storefront catalog order, with a predictable alphabetical fallback
    // for stores that never configured displayOrder
    orderBy: (products, { asc }) => [
      asc(products.displayOrder),
      asc(products.name),
    ],
    with: {
      pricingTiers: true,
      seasonalPricings: {
        with: { tiers: true },
      },
      units: {
        columns: {
          id: true,
          lifecycleStatus: true,
          attributes: true,
        },
      },
      tulipMapping: {
        columns: {
          productId: true,
        },
      },
    },
    limit: 500,
  });
  const currentDowntimeUnitIds = await getCurrentDowntimeUnitIds(
    result.flatMap((product) => product.units.map((unit) => unit.id)),
    storeId,
  );
  const effectiveQuantities = await getEffectiveProductQuantities(
    db,
    result.map((product) => product.id),
  );

  return result
    .map((p) => ({
      ...p,
      quantity: p.trackUnits
        ? effectiveQuantities.get(p.id) ?? 0
        : p.quantity,
      tulipInsurable: Boolean(p.tulipMapping?.productId),
      units: p.units.map((unit) => ({
        lifecycleStatus: unit.lifecycleStatus,
        attributes: unit.attributes ?? null,
        inDowntimeNow: currentDowntimeUnitIds.has(unit.id),
      })),
      // As the server's catalogue reads them (`loadPricingCatalog`): the form prices with them.
      seasonalPricings:
        buildSeasonalPricingConfigs(
          p.seasonalPricings,
          p.seasonalPricings.flatMap((sp) => sp.tiers),
        ).get(p.id) ?? [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

// Fetch existing reservations for availability conflict checking
async function getActiveReservations(
  storeId: string,
  pendingBlocksAvailability: boolean,
) {
  // Get reservations that are active or upcoming (not cancelled/rejected/completed)
  // Only look at reservations from 30 days ago to avoid loading too much data
  const thirtyDaysAgo = subDays(new Date(), 30);

  const blockingStatuses = getBlockingReservationStatuses(
    pendingBlocksAvailability,
  );

  const activeReservations = await db.query.reservations.findMany({
    where: and(
      eq(reservations.storeId, storeId),
      inArray(reservations.status, blockingStatuses),
      // A test reservation holds no stock.
      excludeTestReservations(),
      or(
        gte(reservations.endDate, thirtyDaysAgo),
        exists(
          db
            .select({ id: reservationItems.id })
            .from(reservationItems)
            .innerJoin(products, eq(reservationItems.productId, products.id))
            .where(
              and(
                eq(reservationItems.reservationId, reservations.id),
                eq(products.storeId, storeId),
                eq(products.stockKind, 'consumable'),
              ),
            ),
        ),
      ),
    ),
    with: {
      items: {
        columns: {
          productId: true,
          quantity: true,
          consumedQuantity: true,
          combinationKey: true,
        },
        with: {
          product: {
            columns: { stockKind: true },
          },
          returns: ACTIVE_RETURNS,
        },
      },
    },
    columns: {
      id: true,
      startDate: true,
      endDate: true,
      status: true,
    },
  });

  // What came back early is free from its return (S7).
  return activeReservations.flatMap((reservation) =>
    splitByReturns({
      ...reservation,
      items: reservation.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        consumedQuantity: item.consumedQuantity,
        combinationKey: item.combinationKey,
        stockKind: item.product?.stockKind ?? 'returnable',
        returns: item.returns,
      })),
    }),
  );
}

interface NewReservationPageProps {
  searchParams: Promise<{ source?: string | string[] }>;
}

export default async function NewReservationPage({
  searchParams,
}: NewReservationPageProps) {
  const t = await getTranslations('dashboard.reservations');
  const store = await getCurrentStore();
  const { source } = await searchParams;
  const openReplaySource = resolveDashboardCreationSource(source);

  if (!store) {
    redirect('/onboarding');
  }

  const deliverySettings = store.settings?.delivery;
  const [
    customersList,
    productsList,
    activeReservations,
    activeStoreLocations,
  ] = await Promise.all([
    getCustomers(store.id),
    getProductsWithTiers(store.id),
    getActiveReservations(
      store.id,
      store.settings?.pendingBlocksAvailability ?? true,
    ),
    deliverySettings?.multiLocationEnabled
      ? db.query.storeLocations.findMany({
          where: and(
            eq(storeLocations.storeId, store.id),
            eq(storeLocations.isActive, true),
          ),
          orderBy: (storeLocations, { asc }) => [asc(storeLocations.createdAt)],
        })
      : Promise.resolve([]),
  ]);
  const tulipSettings = (await resolveTulipIntegrationForStore(store.id))
    .settings;
  const tulipInsuranceMode =
    getDashboardTulipInsuranceModeFromSettings(tulipSettings);

  return (
    <div className="space-y-xxl">
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderTitle>{t('addReservation')}</PageHeaderTitle>
          <PageHeaderDescription>{t('createManually')}</PageHeaderDescription>
        </PageHeaderContent>
        {NewReservationScenarioPicker && (
          <PageHeaderActions>
            <NewReservationScenarioPicker />
          </PageHeaderActions>
        )}
      </PageHeader>

      <NewReservationFormBoundary
        openReplaySource={openReplaySource}
        customers={customersList}
        products={productsList}
        taxSettings={store.settings?.tax}
        currency={reservationCurrency(null, store.settings)}
        // The server's clock decides which promotions are in force, not the browser's.
        pricedAt={new Date()}
        tulipInsuranceMode={tulipInsuranceMode}
        businessHours={store.settings?.businessHours}
        advanceNoticeMinutes={store.settings?.advanceNoticeMinutes || 0}
        pendingBlocksAvailability={
          (store.settings?.pendingBlocksAvailability) ?? true
        }
        turnoverBufferMinutes={store.settings?.turnoverBufferMinutes ?? 0}
        existingReservations={activeReservations}
        deliverySettings={deliverySettings}
        storeLatitude={store.latitude ? parseFloat(store.latitude) : null}
        storeLongitude={store.longitude ? parseFloat(store.longitude) : null}
        storeAddress={store.address}
        storeLocations={[
          {
            id: null,
            name: store.name,
            address: store.address ?? null,
            city: null,
            postalCode: null,
            country: store.settings?.country ?? 'FR',
          },
          ...activeStoreLocations.map((location) => ({
            id: location.id,
            name: location.name,
            address: location.address,
            city: location.city,
            postalCode: location.postalCode,
            country: location.country,
          })),
        ]}
      />
    </div>
  );
}
