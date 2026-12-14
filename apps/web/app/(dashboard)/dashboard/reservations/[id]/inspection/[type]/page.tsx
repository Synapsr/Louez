import { notFound, redirect } from 'next/navigation';

import { and, eq, inArray } from 'drizzle-orm';
import { getTranslations } from 'next-intl/server';

import { db } from '@louez/db';
import {
  customers,
  inspectionItems,
  inspectionPhotos,
  inspections,
  productUnits,
  products,
  reservationItemUnits,
  reservationItems,
  reservations,
  users,
} from '@louez/db';
import { DEFAULT_INSPECTION_SETTINGS } from '@louez/types';
import type { ConditionRating, InspectionType } from '@louez/types';

import { DashboardBreadcrumbLabel } from '@/components/dashboard/dashboard-breadcrumbs-context';

import { getCurrentStore } from '@/lib/store-context';

import { InspectionView } from './components/inspection-view';
import { InspectionWizard } from './components/inspection-wizard';

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface PageProps {
  params: Promise<{
    id: string;
    type: string;
  }>;
}

type InspectionWizardItem = {
  id: string;
  reservationItemId: string;
  quantity: number;
  productUnitId: string | null;
  unitIdentifier: string | null;
  product: {
    id: string;
    name: string;
    images: string[];
  };
};

export default async function InspectionPage({ params }: PageProps) {
  const { id: reservationId, type } = await params;

  // Validate type
  if (type !== 'departure' && type !== 'return') {
    notFound();
  }

  const inspectionType = type as InspectionType;

  const store = await getCurrentStore();
  if (!store) {
    redirect('/login');
  }

  const settings = store.settings as {
    inspection?: typeof DEFAULT_INSPECTION_SETTINGS;
  } | null;
  const inspectionSettings =
    settings?.inspection || DEFAULT_INSPECTION_SETTINGS;

  // Check if inspections are enabled
  if (!inspectionSettings.enabled) {
    redirect(`/dashboard/reservations/${reservationId}`);
  }

  // Everything the page may need, at once: each query is a round trip, and
  // waiting on one before the next made opening the inspection slow.
  const [[reservation], [existingInspection], reservationItemsData] =
    await Promise.all([
      db
        .select({
          id: reservations.id,
          number: reservations.number,
          status: reservations.status,
          customerFirstName: customers.firstName,
          customerLastName: customers.lastName,
        })
        .from(reservations)
        .leftJoin(customers, eq(customers.id, reservations.customerId))
        .where(
          and(
            eq(reservations.id, reservationId),
            eq(reservations.storeId, store.id),
          ),
        )
        .limit(1),
      db
        .select({
          id: inspections.id,
          type: inspections.type,
          status: inspections.status,
          hasDamage: inspections.hasDamage,
          notes: inspections.notes,
          performedById: inspections.performedById,
          createdAt: inspections.createdAt,
          signedAt: inspections.signedAt,
          customerSignature: inspections.customerSignature,
        })
        .from(inspections)
        .innerJoin(reservations, eq(reservations.id, inspections.reservationId))
        .where(
          and(
            eq(inspections.reservationId, reservationId),
            eq(reservations.storeId, store.id),
            eq(inspections.type, inspectionType),
          ),
        )
        .limit(1),
      db
        .select({
          id: reservationItems.id,
          quantity: reservationItems.quantity,
          productId: reservationItems.productId,
          productName: products.name,
          productImages: products.images,
        })
        .from(reservationItems)
        .innerJoin(products, eq(products.id, reservationItems.productId))
        .innerJoin(reservations, eq(reservations.id, reservationItems.reservationId))
        .where(
          and(
            eq(reservationItems.reservationId, reservationId),
            eq(reservations.storeId, store.id),
          ),
        ),
    ]);

  if (!reservation) {
    notFound();
  }

  const tInspection = await getTranslations('dashboard.settings.inspection');
  const inspectionBreadcrumbLabel =
    inspectionType === 'departure'
      ? tInspection('wizard.departureInspection')
      : tInspection('wizard.returnInspection');
  const breadcrumbLabels = (
    <>
      <DashboardBreadcrumbLabel
        pathname={`/dashboard/reservations/${reservationId}`}
        label={`#${reservation.number}`}
      />
      <DashboardBreadcrumbLabel label={inspectionBreadcrumbLabel} />
    </>
  );

  const customerName = reservation.customerFirstName
    ? `${reservation.customerFirstName} ${reservation.customerLastName ?? ''}`.trim()
    : 'Client';

  // If inspection exists, show the view
  if (existingInspection) {
    const [performer, items] = await Promise.all([
      existingInspection.performedById
        ? db
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, existingInspection.performedById))
            .limit(1)
            .then(([row]) => row)
        : Promise.resolve(undefined),
      db
        .select({
          id: inspectionItems.id,
          productSnapshot: inspectionItems.productSnapshot,
          overallCondition: inspectionItems.overallCondition,
          notes: inspectionItems.notes,
        })
        .from(inspectionItems)
        .where(eq(inspectionItems.inspectionId, existingInspection.id)),
    ]);
    const performedByName = performer?.name || null;

    // Every item's photos in one query.
    const photos =
      items.length > 0
        ? await db
            .select({
              id: inspectionPhotos.id,
              inspectionItemId: inspectionPhotos.inspectionItemId,
              photoUrl: inspectionPhotos.photoUrl,
              thumbnailUrl: inspectionPhotos.thumbnailUrl,
              caption: inspectionPhotos.caption,
            })
            .from(inspectionPhotos)
            .where(
              inArray(
                inspectionPhotos.inspectionItemId,
                items.map((item) => item.id),
              ),
            )
        : [];

    const itemsWithPhotos = items.map((item) => {
      const productSnapshot = item.productSnapshot as {
        name?: string;
        unitIdentifier?: string | null;
      };
      const productName = productSnapshot?.unitIdentifier
        ? `${productSnapshot.name || 'Équipement'} — ${productSnapshot.unitIdentifier}`
        : productSnapshot?.name || 'Équipement';

      return {
        id: item.id,
        productName,
        condition: item.overallCondition as ConditionRating,
        notes: item.notes,
        photos: photos
          .filter((photo) => photo.inspectionItemId === item.id)
          .map((p) => ({
            id: p.id,
            url: p.photoUrl,
            thumbnailUrl: p.thumbnailUrl,
            caption: p.caption,
          })),
      };
    });

    return (
      <>
        {breadcrumbLabels}
        <InspectionView
          inspection={{
            id: existingInspection.id,
            type: existingInspection.type as InspectionType,
            status: existingInspection.status as
              | 'draft'
              | 'completed'
              | 'signed',
            hasDamage: existingInspection.hasDamage,
            notes: existingInspection.notes,
            performedByName,
            createdAt: existingInspection.createdAt,
            signedAt: existingInspection.signedAt,
            customerSignature: existingInspection.customerSignature,
            items: itemsWithPhotos,
          }}
          reservationId={reservationId}
          reservationNumber={reservation.number}
          customerName={customerName}
          requireSignature={inspectionSettings.requireCustomerSignature}
        />
      </>
    );
  }

  // Validate reservation status for creating new inspection
  if (inspectionType === 'departure' && reservation.status !== 'confirmed') {
    redirect(`/dashboard/reservations/${reservationId}`);
  }

  if (inspectionType === 'return' && reservation.status !== 'ongoing') {
    redirect(`/dashboard/reservations/${reservationId}`);
  }

  const reservationItemIds = reservationItemsData.map((item) => item.id);
  const assignedUnits =
    reservationItemIds.length > 0
      ? await db
          .select({
            reservationItemId: reservationItemUnits.reservationItemId,
            productUnitId: productUnits.id,
            identifier: productUnits.identifier,
          })
          .from(reservationItemUnits)
          .innerJoin(
            productUnits,
            eq(productUnits.id, reservationItemUnits.productUnitId),
          )
          .where(
            inArray(reservationItemUnits.reservationItemId, reservationItemIds),
          )
      : [];

  const assignedUnitsByItemId = new Map<
    string,
    Array<{ productUnitId: string; identifier: string }>
  >();

  for (const unit of assignedUnits) {
    const units = assignedUnitsByItemId.get(unit.reservationItemId) ?? [];
    units.push({
      productUnitId: unit.productUnitId,
      identifier: unit.identifier,
    });
    assignedUnitsByItemId.set(unit.reservationItemId, units);
  }

  const formattedItems = reservationItemsData
    .filter((item) => item.productId !== null)
    .flatMap<InspectionWizardItem>((item) => {
      const product = {
        id: item.productId as string,
        name: item.productName,
        images: (item.productImages as string[]) || [],
      };
      const itemAssignedUnits = assignedUnitsByItemId.get(item.id) ?? [];

      if (itemAssignedUnits.length === 0) {
        return [
          {
            id: item.id,
            reservationItemId: item.id,
            quantity: item.quantity,
            productUnitId: null,
            unitIdentifier: null,
            product,
          },
        ];
      }

      const unitRows = itemAssignedUnits.map((unit) => ({
        id: `${item.id}-${unit.productUnitId}`,
        reservationItemId: item.id,
        quantity: 1,
        productUnitId: unit.productUnitId,
        unitIdentifier: unit.identifier,
        product,
      }));

      const unassignedQuantity = item.quantity - itemAssignedUnits.length;
      if (unassignedQuantity <= 0) {
        return unitRows;
      }

      return [
        ...unitRows,
        {
          id: item.id,
          reservationItemId: item.id,
          quantity: unassignedQuantity,
          productUnitId: null,
          unitIdentifier: null,
          product,
        },
      ];
    });

  return (
    <>
      {breadcrumbLabels}
      <InspectionWizard
        reservationId={reservationId}
        reservationNumber={reservation.number}
        customerName={customerName}
        type={inspectionType}
        items={formattedItems}
        requireSignature={inspectionSettings.requireCustomerSignature}
        maxPhotosPerItem={inspectionSettings.maxPhotosPerItem}
      />
    </>
  );
}
