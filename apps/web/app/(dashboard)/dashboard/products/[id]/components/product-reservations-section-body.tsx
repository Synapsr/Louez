'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { parseAsStringLiteral, useQueryState } from 'nuqs';

import { CalendarRange, List } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
  ToggleGroup,
  ToggleGroupItem,
} from '@louez/ui';
import type { StockKind } from '@louez/types';

import {
  ReservationConfirmDialogs,
  useReservationActions,
} from '@/app/(dashboard)/dashboard/reservations/reservations-actions';
import { ReservationsCardView } from '@/app/(dashboard)/dashboard/reservations/reservations-card-view';
import type { Reservation } from '@/app/(dashboard)/dashboard/reservations/reservations-types';
import type { StoreTargetStatus } from '@louez/api/contracts/reservations';
import { EmptyState } from '@/components/ui/empty-state';

import type { ProductTimelineData } from './reservations-timeline/types';

import { ProductReservationsTimeline } from './reservations-timeline/product-reservations-timeline';

interface ProductReservationsSectionBodyProps {
  reservationsPage: { items: Reservation[]; total: number };
  currency: string;
  timezone?: string;
  productId: string;
  trackUnits: boolean;
  stockKind: StockKind;
  units: { id: string; identifier: string }[];
  quantity: number;
  readOnly?: boolean;
  /** Drag-to-create on the timeline; off for an archived product. */
  canCreate?: boolean;
  data?: ProductTimelineData;
  initialDate?: Date;
  onOpenReservation?: (id: string) => void;
  getReservationHref?: (id: string) => string;
}

export const ProductReservationsSectionBody = ({
  reservationsPage,
  currency,
  timezone,
  productId,
  trackUnits,
  stockKind,
  units,
  quantity,
  readOnly = false,
  canCreate = true,
  data,
  initialDate,
  onOpenReservation,
  getReservationHref,
}: ProductReservationsSectionBodyProps) => {
  const t = useTranslations('dashboard.products.detail.reservations');
  const router = useRouter();

  // View mode is URL-persisted (`resaView`) so timeline links are shareable.
  const [storedViewMode, setViewMode] = useQueryState(
    'resaView',
    parseAsStringLiteral(['list', 'calendar'] as const)
      .withDefault('calendar')
      .withOptions({ history: 'replace' }),
  );

  const viewMode = readOnly ? 'calendar' : storedViewMode;

  const handleViewModeChange = (value: string[]) => {
    const selected = value[0];
    if (readOnly || (selected !== 'list' && selected !== 'calendar')) return;
    void setViewMode(selected);
  };

  // Shared quick actions (accept / reject / picked up / returned) from the
  // reservations page. The list here is server-rendered, so refresh after
  // each mutation to reflect the new status.
  const {
    loadingAction,
    handleStatusChange,
    openRejectDialog,
    confirmDialogsProps,
  } = useReservationActions();

  const handleStatusChangeAndRefresh = async (
    e: React.MouseEvent,
    reservation: Reservation,
    newStatus: StoreTargetStatus,
  ) => {
    await handleStatusChange(e, reservation, newStatus);
    router.refresh();
  };

  const handleRejectAndRefresh = async (reason: string | undefined) => {
    await confirmDialogsProps.handleReject(reason);
    router.refresh();
  };

  const handleConfirmAnywayAndRefresh = async () => {
    await confirmDialogsProps.handleConfirmAnyway();
    router.refresh();
  };

  return (
    <>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarRange className="h-4 w-4" />
          {t('title')}
        </CardTitle>
        <CardAction>
          <ToggleGroup value={[viewMode]} onValueChange={handleViewModeChange}>
            <ToggleGroupItem disabled={readOnly} value="list" aria-label={t('viewList')}>
              <List className="h-4 w-4" />
            </ToggleGroupItem>
            <ToggleGroupItem value="calendar" aria-label={t('viewCalendar')}>
              <CalendarRange className="h-4 w-4" />
            </ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent>
        {viewMode === 'calendar' ? (
          <ProductReservationsTimeline
            productId={productId}
            currency={currency}
            trackUnits={trackUnits}
            stockKind={stockKind}
            units={units}
            quantity={quantity}
            readOnly={readOnly}
            canCreate={canCreate}
            data={data}
            initialDate={initialDate}
            persistFilters={!readOnly}
            onOpenReservation={onOpenReservation}
            getReservationHref={getReservationHref}
          />
        ) : reservationsPage.items.length === 0 ? (
          <EmptyState icon={CalendarRange} title={t('empty')} />
        ) : (
          <>
            <ReservationsCardView
              reservations={reservationsPage.items}
              currency={currency}
              timezone={timezone}
              loadingAction={loadingAction}
              handleStatusChange={handleStatusChangeAndRefresh}
              openRejectDialog={openRejectDialog}
            />
            <ReservationConfirmDialogs
              {...confirmDialogsProps}
              handleReject={handleRejectAndRefresh}
              handleConfirmAnyway={handleConfirmAnywayAndRefresh}
            />
            {reservationsPage.total > reservationsPage.items.length && (
              <p className="text-muted-foreground mt-3 text-center text-xs">
                {t('viewAllHint', { total: reservationsPage.total })}{' '}
                <Link href="/dashboard/reservations" className="underline">
                  {t('viewAllLink')}
                </Link>
              </p>
            )}
          </>
        )}
      </CardContent>
    </>
  );
}
