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

import { useStartStripeAccountMigration } from "@/components/dashboard/stripe-account-migration/use-start-stripe-account-migration";
import { useStripeAccountMigrationPromptViewed } from "@/components/dashboard/stripe-account-migration/use-stripe-account-migration-prompt-viewed";

import { cancelStripeAccountMigration } from "./actions";

interface StripeAccountMigrationCardProps {
  /** The store is onboarding its own account already: to resume, or to give up. */
  onboarding: boolean;
}

/**
 * The offer, at the top of the payment settings, of a Stripe account of the store's own
 * to a store on an account the platform manages: shown as long as it is on one, to a
 * member who manages the settings. Its onboarding happens while the active account keeps
 * taking payments; once started, it can be resumed or given up.
 */
export const StripeAccountMigrationCard = ({ onboarding }: StripeAccountMigrationCardProps) => {
  const t = useTranslations("dashboard.stripeAccountMigration");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const migration = useStartStripeAccountMigration("settings");
  const [isCanceling, setIsCanceling] = useState(false);
  useStripeAccountMigrationPromptViewed("settings");

  const cancel = async () => {
    setIsCanceling(true);
    try {
      const result = await cancelStripeAccountMigration();
      if (result.error) {
        toastManager.add({ title: tErrors(result.error.replace("errors.", "")), type: "error" });
        return;
      }
      toastManager.add({ title: t("canceled"), type: "success" });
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
