'use client';

import Link from 'next/link';

import { Archive, Trash2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';

import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogPanel,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertTitle,
  Button,
} from '@louez/ui';
import { TriangleAlertIcon } from '@louez/ui/icons';

import { useStoreTimezone } from '@/contexts/store-context';

import type { ReservationsCheck } from '../hooks/use-product-actions';

/** Reservations named in the dialog; the others are counted. */
const SHOWN_RESERVATIONS = 3;

interface ProductReservationsCheckDialogProps {
  check: ReservationsCheck;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (choice: ReservationsCheck['action']) => void;
}

/**
 * Asked before archiving or deleting a product that upcoming reservations
 * hold: it names them, and offers to archive, which keeps them whole.
 * Deleting stays possible when it is what the user asked for.
 */
export const ProductReservationsCheckDialog = ({
  check,
  open,
  onOpenChange,
  onConfirm,
}: ProductReservationsCheckDialogProps) => {
  const t = useTranslations('dashboard.products');
  const tCommon = useTranslations('common');
  const format = useFormatter();
  const timeZone = useStoreTimezone();
  const { action, product, reservations } = check;
  const shown = reservations.items.slice(0, SHOWN_RESERVATIONS);
  const others = reservations.total - shown.length;
  // An archived product can only be deleted: archiving is no way out then.
  const canArchive = product.status !== 'archived';

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogIcon tone="destructive">
            {action === 'delete' ? <Trash2 /> : <Archive />}
          </AlertDialogIcon>
          <AlertDialogTitle>
            {action === 'delete'
              ? product.name
                ? t('deleteConfirm.titleWithName', { name: product.name })
                : t('deleteConfirm.title')
              : t('archiveConfirm.title')}
          </AlertDialogTitle>
          {action === 'delete' && (
            <AlertDialogDescription>{t('deleteConfirm.description')}</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogPanel>
          <Alert variant="warning">
            <TriangleAlertIcon aria-hidden="true" />
            <AlertTitle>
              {t('upcomingReservations.title', { count: reservations.total })}
            </AlertTitle>
            <AlertDescription>
              <ul className="space-y-xs">
                {shown.map((reservation) => (
                  <li key={reservation.id} className="text-muted-foreground">
                    <Link
                      href={`/dashboard/reservations/${reservation.id}`}
                      target="_blank"
                      className="text-foreground font-medium underline-offset-4 hover:underline"
                    >
                      #{reservation.number}
                    </Link>
                    {' · '}
                    {reservation.customerName}
                    {' · '}
                    {format.dateTimeRange(reservation.startDate, reservation.endDate, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      timeZone,
                    })}
                  </li>
                ))}
                {others > 0 && (
                  <li className="text-muted-foreground">
                    {t('upcomingReservations.more', { count: others })}
                  </li>
                )}
              </ul>
              {canArchive && (
                <p className="text-muted-foreground text-body-s">
                  {t('upcomingReservations.archiveHint')}
                </p>
              )}
            </AlertDescription>
          </Alert>
        </AlertDialogPanel>
        <AlertDialogFooter variant="stacked">
          <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
            {tCommon('cancel')}
          </AlertDialogClose>
          {action === 'delete' && (
            <Button variant="destructive" size="xl" onClick={() => onConfirm('delete')}>
              <Trash2 className="h-4 w-4" />
              {tCommon('delete')}
            </Button>
          )}
          {canArchive && (
            <Button size="xl" onClick={() => onConfirm('archive')}>
              {t('archive')}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
};
