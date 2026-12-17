'use client';

import { useEffect, useState } from 'react';

import { useRouter } from 'next/navigation';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { PackageMinusIcon } from 'lucide-react';

import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toastManager,
} from '@louez/ui';

import { invalidateProductInventory } from '@/lib/orpc/invalidation';
import { orpc } from '@/lib/orpc/react';

import type { ProductInventoryUnit } from '../../queries';
import { ConflictsPanel } from './conflicts-panel';
import {
  RETIREMENT_REASON_OPTIONS,
  type RetirementReasonOption,
  isRetirementReasonOption,
} from './inventory.constants';
import type { InventoryConflict } from './unit-types';
import { getApiErrorMessage } from './util.inventory-format';

interface RetireDialogProps {
  open: boolean;
  unit: ProductInventoryUnit | null;
  onOpenChange: (open: boolean) => void;
}

export const RetireDialog = ({
  open,
  unit,
  onOpenChange,
}: RetireDialogProps) => {
  const t = useTranslations('dashboard.inventory.retireDialog');
  const tReasons = useTranslations('dashboard.inventory.retirementReasons');
  const tErrors = useTranslations('errors');
  const router = useRouter();
  const queryClient = useQueryClient();
  const retireMutation = useMutation(
    orpc.dashboard.products.retireUnit.mutationOptions(),
  );
  // « Broken » preselected, as before: the commonest reason, one pick less.
  const [reason, setReason] = useState<RetirementReasonOption | null>('broken');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [conflicts, setConflicts] = useState<InventoryConflict[]>([]);

  useEffect(() => {
    if (!open) {
      return;
    }

    setReason('broken');
    setNote('');
    setIsSubmitting(false);
    setConflicts([]);
  }, [open, unit?.id]);

  const handleSubmit = async () => {
    if (!unit || !reason) {
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await retireMutation.mutateAsync({
        unitId: unit.id,
        reason,
        note,
      });

      toastManager.add({ title: t('successToast'), type: 'success' });
      await invalidateProductInventory(queryClient);
      router.refresh();

      if (result.conflicts.length > 0) {
        setConflicts(result.conflicts);
        return;
      }

      onOpenChange(false);
    } catch (error) {
      toastManager.add({
        title: getApiErrorMessage(error, tErrors),
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogIcon tone="destructive">
            <PackageMinusIcon />
          </DialogIcon>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {unit ? t('description', { identifier: unit.identifier }) : ''}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-xl">
            <p className="bg-muted corner-m edge-s p-l text-body-m">
              {t('confirmationCopy')}
            </p>

            <div className="grid gap-m">
              <Label id="retirement-reason-label">{t('reason')}</Label>
              <Select
                value={reason}
                onValueChange={(value) => {
                  if (value && isRetirementReasonOption(value)) {
                    setReason(value);
                  }
                }}
              >
                <SelectTrigger aria-labelledby="retirement-reason-label" aria-required>
                  <SelectValue placeholder={t('reasonPlaceholder')}>
                    {reason ? tReasons(reason) : null}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {RETIREMENT_REASON_OPTIONS.map((option) => (
                    <SelectItem
                      key={option}
                      value={option}
                      label={tReasons(option)}
                    >
                      {tReasons(option)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-m">
              <Label htmlFor="retirement-note">{t('note')}</Label>
              <Textarea
                id="retirement-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder={t('notePlaceholder')}
              />
            </div>

            {unit && conflicts.length > 0 ? (
              <ConflictsPanel conflicts={conflicts} fromUnitId={unit.id} />
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter variant="stacked">
          <DialogClose render={<Button variant="ghost" size="lg" />}>
            {t('close')}
          </DialogClose>
          <Button
            variant="destructive"
            size="xl"
            onClick={handleSubmit}
            isPending={isSubmitting}
            disabled={!unit || !reason}
          >
            {t('submit')}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
