"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  toastManager,
} from "@louez/ui";

import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { apiErrorKey, isLateFeeUnseen } from "@/lib/orpc/errors";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import { formatStoreDate } from "@/lib/utils/store-date";

import { CustomerEmailPreview } from "./customer-email-preview";

import { PartialReturnEmailOption } from "./partial-return-email-option";
import { PartialReturnLineRow } from "./partial-return-line-row";
import { ReturnLateFeeRow } from "./return-late-fee-row";
import { useReturnLateFee } from "./use-return-late-fee";
import {
  EMPTY_SELECTION,
  buildRecordReturnInput,
  maintenanceConflictNumbers,
  newReturnActionKey,
  partialReturnEmailOption,
  partialReturnReceipt,
  returnableLines,
  returnedQuantities,
  selectedCount,
  setBulk,
  toggleMaintenance,
  toggleUnit,
  type PartialReturnItem,
} from "./util.partial-returns";

interface PartialReturnDialogProps {
  reservationId: string;
  endDate: Date;
  items: readonly PartialReturnItem[];
  /** The store's partial return e-mail is on (Settings > Notifications). */
  emailEnabled: boolean;
  /** A unit coming back damaged may go into maintenance: the units' right, never on a test reservation. */
  maintenanceAllowed: boolean;
  customerEmail: string | null;
  /** The customer's name, for the receipt's preview. */
  customerName: string;
  /** A deposit is held until everything is back: the receipt says so. */
  depositHeld: boolean;
  currency: string;
  /** The reservation keeps a late fee rule: what comes back late costs something. */
  hasLateFeeRule: boolean;
  onClose: () => void;
}

/**
 * Part of an ongoing reservation comes back: the store ticks what, line by
 * line, and whether the customer gets the receipt. Mounted for one opening:
 * its action key is drawn then, so a double click or a retry records the
 * return, and e-mails the customer, once.
 */
export const PartialReturnDialog = ({
  reservationId,
  endDate,
  items,
  emailEnabled,
  maintenanceAllowed,
  customerEmail,
  customerName,
  depositHeld,
  currency,
  hasLateFeeRule,
  onClose,
}: PartialReturnDialogProps) => {
  const t = useTranslations("dashboard.reservations.partialReturn");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const timezone = useStoreTimezone();
  const { intl: formatLocale } = useFormatLocale();
  const queryClient = useQueryClient();

  const emailOption = partialReturnEmailOption({ emailEnabled, customerEmail });
  const [actionKey] = useState(newReturnActionKey);
  const [selection, setSelection] = useState(EMPTY_SELECTION);
  const [notifyCustomer, setNotifyCustomer] = useState(emailOption === "available");
  const returning = useMemo(() => returnedQuantities(selection), [selection]);
  const lateFeeField = useReturnLateFee({
    reservationId,
    endDate,
    hasRule: hasLateFeeRule,
    lines: returning,
  });
  const { fee } = lateFeeField;
  const lateFeeCharged = fee.state === "charged" && fee.amount > 0;
  // The receipt's time: this opening's, as near the real one as a preview gets.
  const [openedAt] = useState(() => new Date());
  const receiptPreview = useMemo(() => {
    const partialReturn = partialReturnReceipt({
      items,
      selection,
      endDate,
      depositHeld,
      returnedAt: openedAt,
      lateFeeCharged,
    });
    return partialReturn ? ({ kind: "partialReturn", partialReturn } as const) : null;
  }, [items, selection, endDate, depositHeld, openedAt, lateFeeCharged]);

  const recordMutation = useMutation(orpc.dashboard.reservations.recordReturn.mutationOptions());
  const lines = returnableLines(items);
  const count = selectedCount(selection);
  const pending = recordMutation.isPending;

  const handleSubmit = async () => {
    try {
      const result = await recordMutation.mutateAsync(
        buildRecordReturnInput({
          reservationId,
          actionKey,
          selection,
          notifyCustomer: emailOption === "available" && notifyCustomer,
          lateFee: lateFeeField.request,
        }),
      );
      toastManager.add({
        title: t("success"),
        description:
          result.customerEmail.status === "queued" ? t("emailQueued") : t("emailNotSent"),
        type: "success",
      });
      if (result.maintenanceConflicts.length > 0) {
        toastManager.add({
          title: t("maintenanceConflicts", {
            numbers: maintenanceConflictNumbers(result.maintenanceConflicts),
          }),
          type: "warning",
        });
      }
      await invalidateReservationAll(queryClient, reservationId);
      onClose();
    } catch (error) {
      const key = apiErrorKey(error);
      if (isLateFeeUnseen(error)) lateFeeField.reread();
      toastManager.add({
        title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
        type: "error",
      });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogPopup className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>
            {t("description", {
              date: formatStoreDate(endDate, timezone, "SHORT_DATETIME", formatLocale),
            })}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {/* As a bottom sheet the panel ends tight on the actions: room under
              the last note keeps it clear of the scroll fade. */}
          <div className="space-y-l max-sm:pb-xxl">
            {lines.map((line) => (
              <PartialReturnLineRow
                key={line.id}
                line={line}
                bulk={selection.bulk[line.id] ?? 0}
                selectedUnitIds={selection.units[line.id] ?? []}
                maintenanceUnitIds={selection.maintenance}
                maintenanceAllowed={maintenanceAllowed}
                disabled={pending}
                onBulkChange={(quantity) =>
                  setSelection((current) => setBulk(current, line.id, quantity))
                }
                onUnitChange={(unitId, selected) =>
                  setSelection((current) => toggleUnit(current, line.id, unitId, selected))
                }
                onMaintenanceChange={(unitId, damaged) =>
                  setSelection((current) => toggleMaintenance(current, unitId, damaged))
                }
              />
            ))}
            <PartialReturnEmailOption
              option={emailOption}
              checked={notifyCustomer}
              disabled={pending}
              onCheckedChange={setNotifyCustomer}
              emailPreview={
                <CustomerEmailPreview
                  reservationId={reservationId}
                  customerName={customerName}
                  preview={receiptPreview}
                  className="-me-s"
                />
              }
            />
            {fee.state === "none" && !lateFeeField.reading && !lateFeeField.failed ? (
              <p className="text-body-s text-muted-foreground">{t("priceUnchanged")}</p>
            ) : (
              <div className="corner-l bg-muted p-l">
                <ReturnLateFeeRow field={lateFeeField} currency={currency} disabled={pending} />
              </div>
            )}
          </div>
        </DialogPanel>
        <DialogFooter className="sm:items-center">
          <p className="text-body-s text-muted-foreground tabular-nums" aria-live="polite">
            {t("selectedCount", { count })}
          </p>
          <Button type="button" variant="ghost" data-dismiss disabled={pending} onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button
            type="button"
            disabled={count === 0 || !lateFeeField.canConfirm}
            isPending={pending}
            onClick={() => void handleSubmit()}
          >
            {t("submit")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
