'use client';

import { CheckSolidIcon } from '@louez/ui/icons'

import { Fragment, useEffect, useState, useTransition } from 'react'

import {
  AlertTriangle,
  Check,
  ChevronsUpDown,
  Info,
} from 'lucide-react';
import { useTranslations } from 'next-intl';

import { toastManager } from '@louez/ui';
import { Button } from '@louez/ui';
import { Badge } from '@louez/ui';
import { Spinner } from '@louez/ui';
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@louez/ui';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@louez/ui';
import { POPUP_ITEM, POPUP_SEPARATOR } from '@louez/ui/lib/popup-styles';
import { Popover, PopoverContent, PopoverTrigger } from '@louez/ui';
import { Tooltip, TooltipContent, TooltipTrigger } from '@louez/ui';
import { cn, type LineAttribute } from '@louez/utils';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { invalidateReservationAll } from '@/lib/orpc/invalidation';
import { orpc } from '@/lib/orpc/react';
import { WarningFillIcon } from "@louez/ui/icons/fill";

interface AvailableUnit {
  id: string;
  identifier: string;
  notes: string | null;
}

type ActionWarning = {
  key: string;
  params?: Record<string, string | number>;
  details?: string;
};

type UnitsQueryData = {
  units: AvailableUnit[];
  assigned: string[];
};

type AssignmentFailure = {
  error: string;
  bufferConflict?: boolean;
  failedUnitIds?: string[];
  attemptedUnitIds?: string[];
};

interface UnitAssignmentSelectorProps {
  reservationId: string;
  reservationItemId: string;
  quantity: number;
  trackUnits: boolean;
  initialAssignedUnitIds?: string[];
  /** The line's options as booked (`describeLineAttributes`). */
  lineAttributes?: LineAttribute[];
  /**
   * Units another booking now holds over these dates (the confirmation's
   * stock check): their slots are flagged, the first one opens to replace it.
   */
  takenUnitIds?: string[];
}

export function UnitAssignmentSelector({
  reservationId,
  reservationItemId,
  quantity,
  trackUnits,
  initialAssignedUnitIds = [],
  lineAttributes = [],
  takenUnitIds = [],
}: UnitAssignmentSelectorProps) {
  const t = useTranslations('dashboard.reservations.unitAssignment');
  const tReservations = useTranslations('dashboard.reservations');
  const tErrors = useTranslations('errors');
  const tCommon = useTranslations('common');
  const queryClient = useQueryClient();

  const formatWarning = (warning: ActionWarning) => {
    const key = warning.key.replace('errors.', '');
    const translated = tErrors(key, warning.params || {});
    return warning.details
      ? `${translated} Cause: ${warning.details}`
      : translated;
  };

  const [isPending, startTransition] = useTransition();
  const [isLoading, setIsLoading] = useState(true);
  const [availableUnits, setAvailableUnits] = useState<AvailableUnit[]>([]);
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>(
    initialAssignedUnitIds,
  );
  // A unit taken elsewhere opens its slot at once: the next step is to pick
  // another one.
  const [openPopovers, setOpenPopovers] = useState<Record<number, boolean>>(() => {
    const firstTaken = initialAssignedUnitIds.findIndex((id) => takenUnitIds.includes(id));
    return firstTaken >= 0 ? { [firstTaken]: true } : {};
  });
  const takenCount = selectedUnitIds.filter((id) => id && takenUnitIds.includes(id)).length;
  const [bufferOverrideFailure, setBufferOverrideFailure] =
    useState<AssignmentFailure | null>(null);

  const unitsQuery = useQuery({
    ...orpc.dashboard.reservations.getAvailableUnitsForItem.queryOptions({
      input: { reservationItemId },
    }),
    enabled: trackUnits,
  });

  useEffect(() => {
    if (!trackUnits) return;

    const units = unitsQuery.data?.units || [];
    const assigned = unitsQuery.data?.assigned || [];

    if (unitsQuery.isError) {
      toastManager.add({ title: tErrors('generic'), type: 'error' });
      setIsLoading(false);
      return;
    }

    if (unitsQuery.isLoading) {
      setIsLoading(true);
      return;
    }

    setAvailableUnits(units);
    // Every choice is saved as soon as it is made, so the slots always mirror
    // the server (optimistically during a save). Units are never pre-selected:
    // an owner who cleared an assignment must find it cleared after a reload.
    if (!bufferOverrideFailure) {
      setSelectedUnitIds(assigned);
    }
    setIsLoading(false);
  }, [
    tErrors,
    trackUnits,
    unitsQuery.data,
    unitsQuery.isError,
    unitsQuery.isLoading,
    bufferOverrideFailure,
  ]);

  // Don't render anything if product doesn't track units
  if (!trackUnits) {
    return null;
  }

  const handleUnitSelect = (slotIndex: number, unitId: string | null) => {
    const newSelected = [...selectedUnitIds];

    // Remove unit from any previous slot if it was selected elsewhere
    if (unitId) {
      const existingIndex = newSelected.indexOf(unitId);
      if (existingIndex !== -1 && existingIndex !== slotIndex) {
        newSelected[existingIndex] = '';
      }
    }

    // Update the current slot
    if (slotIndex < newSelected.length) {
      newSelected[slotIndex] = unitId || '';
    } else {
      // Expand array if needed
      while (newSelected.length < slotIndex) {
        newSelected.push('');
      }
      newSelected[slotIndex] = unitId || '';
    }

    setSelectedUnitIds(newSelected);
    setOpenPopovers((prev) => ({ ...prev, [slotIndex]: false }));
    // Saved right away: a choice left unsaved used to be lost when the owner
    // left the page, e.g. to edit the reservation.
    handleSave(false, newSelected);
  };

  // Fills the empty slots with free units, on request only, and saves them.
  const handleSuggestUnits = () => {
    const taken = new Set(selectedUnitIds.filter(Boolean));
    const free = availableUnits.filter((unit) => !taken.has(unit.id));
    const next = Array.from(
      { length: quantity },
      (_, index) => selectedUnitIds[index] || free.shift()?.id || '',
    );
    setSelectedUnitIds(next);
    handleSave(false, next);
  };

  const getUnitIdentifiers = (unitIds: string[] | undefined) => {
    if (!unitIds || unitIds.length === 0) {
      return '';
    }

    return unitIds
      .map((unitId) => getUnit(unitId)?.identifier ?? unitId)
      .join(', ');
  };

  const showAssignmentFailure = (failure: AssignmentFailure) => {
    // Short of stock, the units themselves are fine: the store reads why.
    const identifiers =
      failure.error === 'errors.insufficientCapacity'
        ? ''
        : getUnitIdentifiers(failure.failedUnitIds);
    toastManager.add({
      title: identifiers
        ? t('invalidUnitsToast', { identifiers })
        : tErrors(failure.error.replace('errors.', '')),
      type: 'error',
    });
  };

  const handleSave = (
    overrideTurnoverBuffer = false,
    overrideUnitIds?: string[],
  ) => {
    startTransition(async () => {
      const sourceUnitIds = overrideUnitIds ?? selectedUnitIds;
      const unitIdsToSave = sourceUnitIds.filter((id) => id && id.length > 0);
      await assignUnitsMutation.mutateAsync({
        reservationItemId,
        unitIds: unitIdsToSave,
        overrideTurnoverBuffer,
      });
    });
  };

  const assignUnitsMutation = useMutation(
    orpc.dashboard.reservations.assignUnitsToItem.mutationOptions({
      onMutate: async (input) => {
        await queryClient.cancelQueries({
          queryKey: orpc.dashboard.reservations.getAvailableUnitsForItem.key({
            input: { reservationItemId: input.reservationItemId },
          }),
        });

        const previous = queryClient.getQueryData<UnitsQueryData>(
          orpc.dashboard.reservations.getAvailableUnitsForItem.key({
            input: { reservationItemId: input.reservationItemId },
          }),
        );

        queryClient.setQueryData(
          orpc.dashboard.reservations.getAvailableUnitsForItem.key({
            input: { reservationItemId: input.reservationItemId },
          }),
          (current: UnitsQueryData | undefined) => ({
            units: current?.units || previous?.units || [],
            assigned: input.unitIds,
          }),
        );

        return { previous };
      },
      onError: (error, input, ctx) => {
        if (ctx?.previous) {
          queryClient.setQueryData(
            orpc.dashboard.reservations.getAvailableUnitsForItem.key({
              input: { reservationItemId: input.reservationItemId },
            }),
            ctx.previous,
          );
        }
        setSelectedUnitIds(ctx?.previous?.assigned ?? initialAssignedUnitIds);
        toastManager.add({ title: tErrors('generic'), type: 'error' });
        void error;
      },
      onSuccess: async (result, input, ctx) => {
        if (
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
        ) {
          const failedUnitIds =
            'failedUnitIds' in result && Array.isArray(result.failedUnitIds)
              ? result.failedUnitIds.filter(
                  (unitId): unitId is string => typeof unitId === 'string',
                )
              : undefined;
          const failure: AssignmentFailure = {
            error: result.error,
            bufferConflict:
              'bufferConflict' in result &&
              typeof result.bufferConflict === 'boolean'
                ? result.bufferConflict
                : undefined,
            failedUnitIds,
            attemptedUnitIds: input.unitIds,
          };

          if (ctx?.previous) {
            queryClient.setQueryData(
              orpc.dashboard.reservations.getAvailableUnitsForItem.key({
                input: { reservationItemId: input.reservationItemId },
              }),
              ctx.previous,
            );
          }
          if (failure.bufferConflict) {
            // Keep the attempted choice on screen while the owner decides.
            setBufferOverrideFailure(failure);
          } else {
            setSelectedUnitIds(ctx?.previous?.assigned ?? initialAssignedUnitIds);
            showAssignmentFailure(failure);
          }
          return;
        }

        toastManager.add({ title: t('saved'), type: 'success' });

        const warnings =
          result && typeof result === 'object' && 'warnings' in result
            ? result.warnings
            : undefined;

        if (Array.isArray(warnings) && warnings.length > 0) {
          const parsedWarnings: ActionWarning[] = warnings
            .filter(
              (warning) =>
                Boolean(warning) &&
                typeof warning === 'object' &&
                'key' in warning &&
                typeof warning.key === 'string',
            )
            .map((warning) => ({
              key: warning.key,
              params:
                warning.params &&
                typeof warning.params === 'object' &&
                !Array.isArray(warning.params)
                  ? Object.fromEntries(
                      Object.entries(warning.params).filter(
                        (entry): entry is [string, string | number] =>
                          typeof entry[1] === 'string' ||
                          typeof entry[1] === 'number',
                      ),
                    )
                  : undefined,
              details:
                typeof warning.details === 'string'
                  ? warning.details
                  : undefined,
            }));

          if (parsedWarnings.length > 0) {
            toastManager.add({
              title: parsedWarnings.map(formatWarning).join(' • '),
              type: 'warning',
            });
          }
        }

        await queryClient.invalidateQueries({
          queryKey: orpc.dashboard.reservations.getAvailableUnitsForItem.key({
            input: { reservationItemId },
          }),
        });
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  // Get assignment status
  const assignedCount = selectedUnitIds.filter(
    (id) => id && id.length > 0,
  ).length;
  const allAssigned = assignedCount === quantity;
  const noneAssigned = assignedCount === 0;

  // Get unit by ID
  const getUnit = (unitId: string) =>
    availableUnits.find((u) => u.id === unitId);

  // Get units available for a specific slot (not selected in other slots)
  const getAvailableForSlot = (slotIndex: number) => {
    const selectedInOtherSlots = selectedUnitIds.filter(
      (id, idx) => idx !== slotIndex && id,
    );
    return availableUnits.filter((u) => !selectedInOtherSlots.includes(u.id));
  };

  if (isLoading) {
    return (
      <div className="text-muted-foreground mt-m flex items-center gap-m text-body-m">
        <Spinner aria-hidden className="h-3 w-3" />
        <span>{tCommon('loading')}</span>
      </div>
    );
  }

  return (
    <div className="bg-muted mt-m space-y-m corner-l p-l">
      {/* The title with its hint beside it; the state, and the suggestion
          while a slot is empty, on the right. */}
      <div className="flex flex-wrap items-center justify-between gap-x-l gap-y-s">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-s text-body-s">
          <span className="font-medium">{t('title')}</span>
          <span className="text-muted-foreground">{t('optional')}</span>
        </p>
        <div className="flex items-center gap-m">
          {takenCount > 0 ? (
            <Badge variant="warning">
              <AlertTriangle className="mr-xs h-3 w-3" />
              {t('toReassign', { count: takenCount })}
            </Badge>
          ) : allAssigned ? (
            <Badge variant="success">
              <CheckSolidIcon className="mr-xs h-3 w-3" />
              {t('allAssigned')}
            </Badge>
          ) : noneAssigned ? (
            <Badge variant="secondary">{t('noneAssigned')}</Badge>
          ) : (
            <Badge variant="pending">
              {t('assignedCount', { assigned: assignedCount, total: quantity })}
            </Badge>
          )}
          {!allAssigned && availableUnits.length > 0 && (
            <Button
              size="xs"
              variant="outline"
              onClick={handleSuggestUnits}
              isPending={isPending}
            >
              {t('suggestUnits')}
            </Button>
          )}
        </div>
      </div>

      {lineAttributes.length > 0 && (
        <div className="flex flex-wrap items-center gap-m">
          <span className="text-muted-foreground text-body-s">
            {t('optionsLabel')}
          </span>
          <div className="flex flex-wrap gap-xs">
            {lineAttributes.map((attr) => (
              <Badge key={attr.key} variant="secondary" className="text-body-s">
                {attr.label}: {attr.value ?? tReservations('openChoice')}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* One row per unit: its label, a select as wide as a unit's name, and
          the unit's note behind an info button when it has one. */}
      <div className="grid grid-cols-[auto_minmax(0,16rem)_auto] items-center justify-start gap-x-l gap-y-s">
        {Array.from({ length: quantity }).map((_, index) => {
          const selectedUnitId = selectedUnitIds[index] || '';
          const selectedUnit = selectedUnitId ? getUnit(selectedUnitId) : null;
          const availableForSlot = getAvailableForSlot(index);
          const slotLabel = t('unit', { number: index + 1 });
          const taken = Boolean(selectedUnitId) && takenUnitIds.includes(selectedUnitId);

          return (
            <Fragment key={index}>
              <span className="text-muted-foreground text-body-s">{slotLabel}</span>
              <Popover
                // Controlled from the first render: never undefined, then a boolean.
                open={openPopovers[index] ?? false}
                onOpenChange={(open) =>
                  setOpenPopovers((prev) => ({ ...prev, [index]: open }))
                }
              >
                <PopoverTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      role="combobox"
                      aria-expanded={openPopovers[index] ?? false}
                      className={cn(
                        'w-full justify-between font-regular',
                        !selectedUnit && 'text-muted-foreground',
                        taken &&
                          'border-warning bg-warning/10 text-warning-ink hover:bg-warning/16',
                      )}
                      disabled={isPending}
                    />
                  }
                >
                  <span className="flex min-w-0 items-center gap-xs truncate font-medium">
                    {taken ? <AlertTriangle aria-hidden className="size-3.5 shrink-0" /> : null}
                    {selectedUnit ? selectedUnit.identifier : t('selectUnit')}
                  </span>
                  <ChevronsUpDown data-slot="icon" className="size-3.5 shrink-0 opacity-50" />
                </PopoverTrigger>
                {/* Tight as a menu: the popup's own padding off (`*:p-zero`), the
                    list's 4 px around the rows. The unit at the start, its check
                    at the end; clearing last, apart, under a hairline. */}
                <PopoverContent className="w-[280px] p-zero *:p-zero" align="start">
                  <Command open items={availableForSlot} keepHighlight={false}>
                    <CommandInput placeholder={t('selectUnit')} size="default" />
                    <CommandEmpty>{t('noUnitsAvailable')}</CommandEmpty>
                    <CommandList className="not-empty:p-xs">
                      <CommandGroup>
                        {availableForSlot.map((unit) => (
                          <CommandItem
                            key={unit.id}
                            value={unit.identifier}
                            onClick={() => handleUnitSelect(index, unit.id)}
                            className="gap-m"
                          >
                            <div className="flex min-w-0 flex-1 flex-col">
                              <span className="font-medium">
                                {unit.identifier}
                              </span>
                              {unit.notes && (
                                <span className="text-muted-foreground line-clamp-1 text-body-s">
                                  {unit.notes}
                                </span>
                              )}
                            </div>
                            {selectedUnitId === unit.id ? (
                              <Check aria-hidden className="size-4 shrink-0" />
                            ) : null}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                  {/* Not one of the list's items (those are units, the search
                      filters them): a row of its own, with its own hover. */}
                  {selectedUnit && (
                    <div className="px-xs pb-xs">
                      <div className={POPUP_SEPARATOR} />
                      <button
                        type="button"
                        onClick={() => handleUnitSelect(index, null)}
                        className={cn(
                          POPUP_ITEM,
                          'w-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:bg-accent',
                        )}
                        data-attr="reservation-detail.unit-clear"
                      >
                        {t('clearSelection')}
                      </button>
                    </div>
                  )}
                </PopoverContent>
              </Popover>
              {/* The unit's note: a real button beside the select (not inside
                  it), focusable, its tooltip naming the unit and the note. */}
              {taken ? (
                <span className="text-warning-ink text-body-s">{t('takenElsewhere')}</span>
              ) : selectedUnit?.notes ? (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        touch
                        className="text-muted-foreground"
                        aria-label={`${t('notes')} (${selectedUnit.identifier}): ${selectedUnit.notes}`}
                        data-attr="reservation-detail.unit-note-info"
                      />
                    }
                  >
                    <Info />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-[240px] text-body-s">
                    {selectedUnit.notes}
                  </TooltipContent>
                </Tooltip>
              ) : (
                <span aria-hidden />
              )}
            </Fragment>
          );
        })}
      </div>

      <AlertDialog
        open={Boolean(bufferOverrideFailure)}
        onOpenChange={(open) => {
          if (!open) {
            setBufferOverrideFailure(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader sky="lagon" layout="hero" heroKey={<WarningFillIcon />}>
            <AlertDialogTitle>{t('bufferConflictTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('bufferConflictDescription', {
                identifiers: getUnitIdentifiers(
                  bufferOverrideFailure?.failedUnitIds,
                ),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>
              {t('bufferConflictCancel')}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button />}
              onClick={() => {
                const request = bufferOverrideFailure;
                setBufferOverrideFailure(null);
                handleSave(true, request?.attemptedUnitIds);
              }}
            >
              {t('bufferConflictConfirm')}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
