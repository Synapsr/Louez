"use client";

import { useSyncExternalStore } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Button,
  toastManager,
} from "@louez/ui";
import { ClockIcon } from "@louez/ui/icons";
import { getCountryTimezones } from "@louez/utils/country-timezone";

import { TimezoneLabel } from "@/components/shared/timezone-label";
import { useStoreHasPermission } from "@/contexts/store-context";
import { usePricingNow } from "@/hooks/use-pricing-now";
import { shouldConfirmTimezone } from "@/lib/dashboard/util.timezone-confirmation";
import { apiErrorText } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { getBrowserTimezone } from "@/lib/utils/util.browser-country-detection";

interface TimezoneConfirmationBannerProps {
  country: string;
  /** The country's main zone, which nobody chose. */
  timezone: string;
}

const subscribeToNothing = () => () => {};
const noTimezone = () => null;

/** Asks once whether the time zone a store got from its country is the right one. */
export const TimezoneConfirmationBanner = ({
  country,
  timezone,
}: TimezoneConfirmationBannerProps) => {
  const t = useTranslations("dashboard.home");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const canManage = useStoreHasPermission("manage_settings");
  const browserTimezone = useSyncExternalStore(subscribeToNothing, getBrowserTimezone, noTimezone);
  const now = usePricingNow();
  const confirm = useMutation(
    orpc.dashboard.settings.updateCompany.mutationOptions({
      onSuccess: () => router.refresh(),
      onError: (error) => toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
    }),
  );
  const zone = getCountryTimezones(country, timezone).find(
    (candidate) => candidate.timezone === timezone,
  );

  if (!canManage || !zone) return null;
  if (!shouldConfirmTimezone({ country, timezone, browserTimezone }, now)) return null;

  return (
    <Alert role="status">
      <ClockIcon />
      <AlertTitle>{t("timezoneConfirmation")}</AlertTitle>
      <AlertDescription>
        <TimezoneLabel {...zone} />
      </AlertDescription>
      <AlertAction>
        <Button
          size="sm"
          variant="ghost"
          disabled={confirm.isPending}
          render={<Link href="/dashboard/settings/company" />}
        >
          {tCommon("edit")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          isPending={confirm.isPending || confirm.isSuccess}
          onClick={() => confirm.mutate({ timezone })}
        >
          {tCommon("yes")}
        </Button>
      </AlertAction>
    </Alert>
  );
};
