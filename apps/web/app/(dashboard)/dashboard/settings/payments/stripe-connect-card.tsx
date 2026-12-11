"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";

import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
  AlertDialogTrigger,
  Badge,
  Button,
  toastManager,
} from "@louez/ui";
import {
  CheckCircleIcon,
  ExternalLinkIcon,
  ReviewSolidIcon,
  SuccessSolidIcon,
  UnlinkIcon,
  WarningIcon,
} from "@louez/ui/icons";

import { SettingsSection } from "@/components/dashboard/settings-section";
import { apiErrorKey } from "@/lib/orpc/errors";
import { stripeFinancesQueries } from "@/lib/queries/stripe-finances.queries";

import { startStripeOnboarding, getStripeDashboardUrl, disconnectStripe } from "./actions";

interface StripeConnectCardProps {
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean;
  stripeOnboardingComplete: boolean;
  /**
   * Whether the account's Stripe dashboard may be opened from here: not for an account
   * other stores the member does not manage share, nor one Stripe gives no dashboard.
   */
  dashboardOpenable: boolean;
}

export function StripeConnectCard({
  stripeAccountId,
  stripeChargesEnabled,
  stripeOnboardingComplete,
  dashboardOpenable,
}: StripeConnectCardProps) {
  const t = useTranslations("dashboard.settings.payments");
  const tErrors = useTranslations("errors");
  const router = useRouter();

  const [isConnecting, setIsConnecting] = useState(false);
  const syncMutation = useMutation({
    ...stripeFinancesQueries.syncStatus(),
    onSuccess: () => {
      toastManager.add({ title: t("synced"), type: "success" });
      router.refresh();
    },
    onError: (error) => {
      toastManager.add({ title: tErrors(apiErrorKey(error) ?? "generic"), type: "error" });
    },
  });
  const [isOpeningDashboard, setIsOpeningDashboard] = useState(false);

  const isConnected = !!stripeAccountId;
  const isActive = stripeChargesEnabled && stripeOnboardingComplete;

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      const result = await startStripeOnboarding();
      if (result.error) {
        toastManager.add({ title: tErrors(result.error.replace("errors.", "")), type: "error" });
      } else if (result.url) {
        window.location.href = result.url;
      }
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSync = () => syncMutation.mutate({});

  const handleOpenDashboard = async () => {
    setIsOpeningDashboard(true);
    try {
      const result = await getStripeDashboardUrl();
      if (result.error) {
        toastManager.add({ title: tErrors(result.error.replace("errors.", "")), type: "error" });
      } else if (result.url) {
        window.open(result.url, "_blank");
      }
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsOpeningDashboard(false);
    }
  };

  const handleDisconnect = async () => {
    const result = await disconnectStripe();
    if (result.error) {
      toastManager.add({ title: tErrors(result.error.replace("errors.", "")), type: "error" });
    } else {
      toastManager.add({ title: t("disconnected"), type: "success" });
      router.refresh();
    }
  };

  const disconnectButton = (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive-ghost" />}>
        <UnlinkIcon className="mr-m h-4 w-4" />
        {t("disconnect")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogIcon tone="destructive">
            <UnlinkIcon />
          </AlertDialogIcon>
          <AlertDialogTitle>{t("disconnectTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("disconnectDescription")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter variant="stacked">
          <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
            {t("cancel")}
          </AlertDialogClose>
          <AlertDialogClose
            render={<Button variant="destructive" size="xl" />}
            onClick={handleDisconnect}
          >
            {t("disconnect")}
          </AlertDialogClose>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const syncButton = (
    <Button variant="outline" onClick={handleSync} isPending={syncMutation.isPending}>
      <RefreshCw data-slot="icon" />
      {t("sync")}
    </Button>
  );

  return (
    <SettingsSection
      title={t("stripeConnect")}
      description={t("stripeConnectDescription")}
      action={
        isConnected && (
          <Badge variant={isActive ? "progress" : "expired"}>
            {isActive ? (
              <>
                <SuccessSolidIcon className="mr-xs h-3 w-3" />
                {t("status.active")}
              </>
            ) : (
              <>
                <ReviewSolidIcon className="mr-xs h-3 w-3" />
                {t("status.incomplete")}
              </>
            )}
          </Badge>
        )
      }
    >
      {/* One block: the account's state, then its actions under the text,
          left-aligned with it. */}
      <div className="space-y-xl">
        {!isConnected ? (
          <p className="text-muted-foreground max-w-prose text-body-m">
            {t("notConnectedDescription")}
          </p>
        ) : isActive ? (
          <p className="flex max-w-prose items-start gap-m text-body-m">
            <CheckCircleIcon className="text-success mt-xxs size-4 shrink-0" />
            {t("activeDescription")}
          </p>
        ) : (
          <Alert variant="warning">
            <WarningIcon />
            <AlertDescription>{t("incompleteDescription")}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-m sm:flex-row sm:flex-wrap">
          {!isConnected ? (
            <Button onClick={handleConnect} isPending={isConnecting}>
              {t("connectStripe")}
            </Button>
          ) : isActive ? (
            <>
              {dashboardOpenable && (
                <Button
                  variant="outline"
                  onClick={handleOpenDashboard}
                  isPending={isOpeningDashboard}
                >
                  <ExternalLinkIcon className="mr-m h-4 w-4" />
                  {t("openDashboard")}
                </Button>
              )}
              {syncButton}
              {disconnectButton}
            </>
          ) : (
            <>
              <Button onClick={handleConnect} isPending={isConnecting}>
                {t("completeSetup")}
              </Button>
              {syncButton}
              {disconnectButton}
            </>
          )}
        </div>
      </div>
    </SettingsSection>
  );
}
