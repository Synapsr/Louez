"use client";

import { Button, toastManager } from "@louez/ui";
import { cn } from "@louez/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PackageCheck, PackageOpen } from "lucide-react";
import { useTranslations } from "next-intl";

import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { apiErrorKey } from "@/lib/orpc/errors";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import { formatStoreDate } from "@/lib/utils/store-date";

/** A confirmed reservation's "Prepared" flag, as the detail page reads it. */
export interface ReservationPreparation {
  preparedAt: Date | null;
  preparedByName: string | null;
  /** What the preparation covers, as read: a change since refuses the mark. */
  token: string;
}

interface ReservationPreparationRowProps {
  reservationId: string;
  preparation: ReservationPreparation;
  readOnly: boolean;
}

/** Whether the team prepared the reservation for pickup, and the toggle that marks it. */
export const ReservationPreparationRow = ({
  reservationId,
  preparation,
  readOnly,
}: ReservationPreparationRowProps) => {
  const t = useTranslations("dashboard.reservations.preparation");
  const tErrors = useTranslations("errors");
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  const queryClient = useQueryClient();
  const setPrepared = useMutation(orpc.dashboard.reservations.setPrepared.mutationOptions());

  const prepared = preparation.preparedAt !== null;

  const toggle = async () => {
    try {
      await setPrepared.mutateAsync({
        id: reservationId,
        prepared: !prepared,
        preparationToken: preparation.token,
      });
      toastManager.add({ title: prepared ? t("unmarked") : t("marked"), type: "success" });
    } catch (error) {
      const key = apiErrorKey(error);
      toastManager.add({
        title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
        type: "error",
      });
    } finally {
      // Marked, or refused because the reservation changed: the page reads it again.
      await invalidateReservationAll(queryClient, reservationId);
    }
  };

  const Icon = prepared ? PackageCheck : PackageOpen;

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg border px-3 py-2",
        prepared
          ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/20"
          : "bg-background/60",
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Icon
          className={cn(
            "h-4 w-4 shrink-0",
            prepared ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground",
          )}
        />
        <div className="min-w-0">
          <p className="text-xs font-medium">{prepared ? t("prepared") : t("notPrepared")}</p>
          {preparation.preparedAt && (
            <p className="truncate text-[11px] text-muted-foreground">
              {t(preparation.preparedByName ? "preparedByOn" : "preparedOn", {
                name: preparation.preparedByName ?? "",
                date: formatStoreDate(
                  preparation.preparedAt,
                  timezone,
                  "COMPACT_DATETIME",
                  formatLocale,
                ),
              })}
            </p>
          )}
        </div>
      </div>
      <Button
        size="sm"
        variant={prepared ? "ghost" : "outline"}
        disabled={readOnly}
        isPending={setPrepared.isPending}
        onClick={() => void toggle()}
      >
        {prepared ? t("unmark") : t("mark")}
      </Button>
    </div>
  );
};
