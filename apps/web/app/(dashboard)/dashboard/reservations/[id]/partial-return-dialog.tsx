"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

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
import { apiErrorKey } from "@/lib/orpc/errors";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import { formatStoreDate } from "@/lib/utils/store-date";

import { PartialReturnEmailOption } from "./partial-return-email-option";
import { PartialReturnLineRow } from "./partial-return-line-row";
import {
  EMPTY_SELECTION,
  buildRecordReturnInput,
  maintenanceConflictNumbers,
  newReturnActionKey,
  partialReturnEmailOption,
  returnableLines,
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
          <div className="space-y-3 max-sm:pb-6">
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
            />
            <p className="text-muted-foreground text-xs">{t("priceUnchanged")}</p>
          </div>
        </DialogPanel>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:items-center">
          <p className="text-muted-foreground text-xs sm:mr-auto" aria-live="polite">
            {t("selectedCount", { count })}
          </p>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button
            type="button"
            disabled={count === 0}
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
