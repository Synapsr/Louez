'use client';

import { useState } from 'react';

import { useRouter } from 'next/navigation';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Package } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toastManager,
} from '@louez/ui';
import type { UnitAttributes } from '@louez/types';

import { EmptyState } from '@/components/ui/empty-state';
import { formatDate } from '@/lib/utils';
import { useFormatLocale } from '@/hooks/use-format-locale';
import { invalidateProductInventory } from '@/lib/orpc/invalidation';
import { orpc } from '@/lib/orpc/react';

import { cn } from '@louez/utils';

import type { ProductInventoryUnit } from '../queries';
import { DowntimeDialog } from './inventory/downtime-dialog';
import { EditUnitDetailsDialog } from './inventory/edit-unit-details-dialog';
import { IndicatorsCell } from './inventory/indicators-cell';
import { RetireDialog } from './inventory/retire-dialog';
import { UnitHistorySheet } from './inventory/unit-history-sheet';
import { UnitRowActions } from './inventory/unit-row-actions';
import {
  formatUnitAttributes,
  getApiErrorMessage,
} from './inventory/util.inventory-format';

interface ProductUnitsTableProps {
  units: ProductInventoryUnit[];
  readOnly?: boolean;
  /** The product's variants, to show each unit's values by their name. */
  variantAxes?: InventoryVariantAxis[];
}

/** A product's variant, as the stock card names it (« Pointure »). */
export interface InventoryVariantAxis {
  key: string;
  label: string;
}

/** One colour per variant, as the tags of the stock card. */
const AXIS_TAG_CLASSES = [
  'bg-blue-500/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  'bg-amber-500/10 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  'bg-violet-500/10 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
];

function isUnitAttributes(value: unknown): value is UnitAttributes {
  return typeof value === 'object' && value !== null;
}

export const ProductUnitsTable = ({
  units,
  readOnly = false,
  variantAxes = [],
}: ProductUnitsTableProps) => {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations('dashboard.products.detail.inventory');
  const tUnits = useTranslations('dashboard.products.form.unitTracking');
  const tInventory = useTranslations('dashboard.inventory');
  const tErrors = useTranslations('errors');
  const router = useRouter();
  const queryClient = useQueryClient();
  const closeDowntimeMutation = useMutation(
    orpc.dashboard.products.closeDowntime.mutationOptions(),
  );
  const reinstateMutation = useMutation(
    orpc.dashboard.products.reinstateUnit.mutationOptions(),
  );

  const [pendingUnitId, setPendingUnitId] = useState<string | null>(null);
  const [selectedDowntimeUnit, setSelectedDowntimeUnit] =
    useState<ProductInventoryUnit | null>(null);
  const [selectedRetireUnit, setSelectedRetireUnit] =
    useState<ProductInventoryUnit | null>(null);
  const [selectedEditUnit, setSelectedEditUnit] =
    useState<ProductInventoryUnit | null>(null);
  const [selectedHistoryUnit, setSelectedHistoryUnit] =
    useState<ProductInventoryUnit | null>(null);

  const handleCloseDowntime = async (unit: ProductInventoryUnit) => {
    if (readOnly || !unit.currentDowntime) {
      return;
    }

    setPendingUnitId(unit.id);
    try {
      await closeDowntimeMutation.mutateAsync({
        downtimeId: unit.currentDowntime.id,
      });

      toastManager.add({
        title: tInventory('toasts.downtimeClosed'),
        type: 'success',
      });
      await invalidateProductInventory(queryClient);
      router.refresh();
    } catch (error) {
      toastManager.add({
        title: getApiErrorMessage(error, tErrors),
        type: 'error',
      });
    } finally {
      setPendingUnitId(null);
    }
  };

  const handleReinstate = async (unit: ProductInventoryUnit) => {
    if (readOnly) return;
    setPendingUnitId(unit.id);
    try {
      await reinstateMutation.mutateAsync({ unitId: unit.id });

      toastManager.add({ title: tInventory('toasts.reinstated'), type: 'success' });
      await invalidateProductInventory(queryClient);
      router.refresh();
    } catch (error) {
      toastManager.add({
        title: getApiErrorMessage(error, tErrors),
        type: 'error',
      });
    } finally {
      setPendingUnitId(null);
    }
  };

  if (units.length === 0) {
    return <EmptyState icon={Package} title={t('noUnits')} />;
  }

  return (
    <>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('identifier')}</TableHead>
              <TableHead>{variantAxes.length > 0 ? tUnits('variantsTitle') : t('attributes')}</TableHead>
              <TableHead>{t('unitStatus')}</TableHead>
              <TableHead className="text-center">
                {tInventory('table.notes')}
              </TableHead>
              <TableHead className="w-[70px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {units.map((unit) => {
              const attributesLabel = formatUnitAttributes(
                isUnitAttributes(unit.attributes) ? unit.attributes : null,
              );
              const isRetired = unit.lifecycleStatus === 'retired';

              return (
                <TableRow key={unit.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <span>{unit.identifier}</span>
                      {pendingUnitId === unit.id ? (
                        <Loader2 className="text-muted-foreground h-3.5 w-3.5 animate-spin" />
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {/* The product's variants by their name, as tags (not the
                        stored key: « shoe-size: 36 »). */}
                    {variantAxes.length > 0 && isUnitAttributes(unit.attributes) ? (
                      <span className="flex flex-wrap gap-1">
                        {variantAxes.map((axis, axisIndex) => {
                          const value = (unit.attributes as Record<string, string>)[axis.key]?.trim();
                          return value ? (
                            <span
                              key={axis.key}
                              title={axis.label}
                              className={cn(
                                'inline-flex h-6 items-center rounded-md px-2 text-xs font-medium',
                                AXIS_TAG_CLASSES[axisIndex % AXIS_TAG_CLASSES.length],
                              )}
                            >
                              <span className="sr-only">{axis.label} : </span>
                              {value}
                            </span>
                          ) : null;
                        })}
                      </span>
                    ) : (
                      attributesLabel || '—'
                    )}
                  </TableCell>
                  <TableCell>
                    {/* One status: in service (available, out today, in
                        downtime) or retired, with why and when. */}
                    {isRetired ? (
                      <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <Badge variant="expired">{t('retired')}</Badge>
                        {unit.retirementReason
                          ? tInventory(
                              `retirementReasons.${unit.retirementReason}`,
                            )
                          : '—'}
                        {unit.retiredAt
                          ? ` · ${formatDate(unit.retiredAt, undefined, formatLocale)}`
                          : ''}
                      </span>
                    ) : unit.currentDowntime ? (
                      <Badge variant="pending">{t('inDowntime')}</Badge>
                    ) : unit.isBusyToday ? (
                      <Badge variant="progress">{t('busyToday')}</Badge>
                    ) : (
                      <Badge variant="success">{t('available')}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    <IndicatorsCell row={unit} />
                  </TableCell>
                  <TableCell>
                    <UnitRowActions
                      row={unit}
                      disabled={readOnly || pendingUnitId === unit.id}
                      onCloseDowntime={handleCloseDowntime}
                      onDeclareDowntime={setSelectedDowntimeUnit}
                      onEditDetails={setSelectedEditUnit}
                      onReinstate={handleReinstate}
                      onRetire={setSelectedRetireUnit}
                      onViewHistory={setSelectedHistoryUnit}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {!readOnly && <>
      <DowntimeDialog
        open={selectedDowntimeUnit !== null}
        unit={selectedDowntimeUnit}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedDowntimeUnit(null);
          }
        }}
      />
      <RetireDialog
        open={selectedRetireUnit !== null}
        unit={selectedRetireUnit}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedRetireUnit(null);
          }
        }}
      />
      <EditUnitDetailsDialog
        open={selectedEditUnit !== null}
        unit={selectedEditUnit}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedEditUnit(null);
          }
        }}
      />
      <UnitHistorySheet
        open={selectedHistoryUnit !== null}
        unit={selectedHistoryUnit}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedHistoryUnit(null);
          }
        }}
      />
      </>}
    </>
  );
}
