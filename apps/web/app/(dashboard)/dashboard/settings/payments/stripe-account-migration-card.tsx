"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  toastManager,
} from "@louez/ui";
import { FastPaymentIcon, ReviewSolidIcon } from "@louez/ui/icons";
import type { ConnectMigrationCancellation } from "@louez/api/services/stripe-connect";

import { useStartStripeAccountMigration } from "@/components/dashboard/stripe-account-migration/use-start-stripe-account-migration";
import { useStripeAccountMigrationPromptViewed } from "@/components/dashboard/stripe-account-migration/use-stripe-account-migration-prompt-viewed";

import { cancelStripeAccountMigration } from "./actions";

interface StripeAccountMigrationCardProps {
  /** The account the store is onboarding already, to resume or to give up; null before. */
  onboardingAccountId: string | null;
}

/** What the member is told once giving up answered (`ConnectMigrationCancellation`). */
const CANCEL_TOASTS = {
  canceled: { key: "canceled", type: "success" },
  switched: { key: "switched.title", type: "success" },
  gone: { key: "cancelGone", type: "info" },
} as const satisfies Record<ConnectMigrationCancellation, { key: string; type: string }>;

/**
 * The offer, at the top of the payment settings, of a Stripe account of the store's own
 * to a store on an account the platform manages: shown as long as it is on one, to a
 * member who manages the settings. Its onboarding happens while the active account keeps
 * taking payments; once started, it can be resumed or given up. Giving up names the
 * onboarding shown, and says what happened to it: given up, or the store switched to
 * it just before, or it was no longer under way.
 */
export const StripeAccountMigrationCard = ({
  onboardingAccountId,
}: StripeAccountMigrationCardProps) => {
  const t = useTranslations("dashboard.stripeAccountMigration");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const migration = useStartStripeAccountMigration("settings");
  const [isCanceling, setIsCanceling] = useState(false);
  useStripeAccountMigrationPromptViewed("settings");

  const onboarding = onboardingAccountId !== null;

  const cancel = async () => {
    if (!onboardingAccountId) return;
    setIsCanceling(true);
    try {
      const result = await cancelStripeAccountMigration(onboardingAccountId);
      if (!result.outcome) {
        toastManager.add({
          title: tErrors((result.error ?? "errors.generic").replace("errors.", "")),
          type: "error",
        });
        return;
      }
      const toast = CANCEL_TOASTS[result.outcome];
      toastManager.add({ title: t(toast.key), type: toast.type });
      router.refresh();
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsCanceling(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <FastPaymentIcon className="size-5 shrink-0" />
              {t("title")}
            </CardTitle>
            <CardDescription>{t("description")}</CardDescription>
          </div>
          {onboarding && (
            <Badge variant="expired" className="shrink-0">
              <ReviewSolidIcon className="mr-1 size-3" />
              {t("onboardingStatus")}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-2">
          <Button onClick={migration.start} isPending={migration.isPending} disabled={isCanceling}>
            {onboarding ? t("resume") : t("start")}
          </Button>
          {onboarding && (
            <Button
              variant="outline"
              onClick={cancel}
              isPending={isCanceling}
              disabled={migration.isPending}
            >
              {t("cancel")}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
