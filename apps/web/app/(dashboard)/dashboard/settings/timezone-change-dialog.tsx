"use client";

import { useTranslations } from "next-intl";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogPanel,
  AlertDialogTitle,
  Button,
} from "@louez/ui";
import { ClockIcon } from "@louez/ui/icons";
import type { CountryTimezone } from "@louez/utils/country-timezone";

import { TimezoneLabel } from "@/components/shared/timezone-label";

interface TimezoneChangeDialogProps {
  open: boolean;
  /** The zone the store would move to. */
  timezone: CountryTimezone;
  /** The reservations not over yet: they show at another time of day. */
  upcomingReservationCount: number;
  isPending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Asked before a store changes time zone: what moves, and what stays as it was. */
export const TimezoneChangeDialog = ({
  open,
  timezone,
  upcomingReservationCount,
  isPending,
  onConfirm,
  onCancel,
}: TimezoneChangeDialogProps) => {
  const t = useTranslations("dashboard.settings.companySettings.timezoneChange");
  const tCommon = useTranslations("common");

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isPending) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogIcon>
            <ClockIcon />
          </AlertDialogIcon>
          <AlertDialogTitle>{t("title")}</AlertDialogTitle>
          <AlertDialogDescription>
            <TimezoneLabel {...timezone} />
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogPanel>
          <ul className="text-muted-foreground list-disc space-y-s ps-xl text-body-m">
            <li>{t("openingHours")}</li>
            {upcomingReservationCount > 0 && (
              <li>{t("reservations", { count: upcomingReservationCount })}</li>
            )}
            <li>{t("prices")}</li>
          </ul>
        </AlertDialogPanel>
        <AlertDialogFooter variant="stacked">
          <AlertDialogClose render={<Button variant="ghost" size="lg" disabled={isPending} />}>
            {tCommon("cancel")}
          </AlertDialogClose>
          <Button size="xl" isPending={isPending} onClick={onConfirm}>
            {tCommon("confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
