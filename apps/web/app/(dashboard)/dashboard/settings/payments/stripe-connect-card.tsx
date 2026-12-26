"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { MoreHorizontal, RefreshCw } from "lucide-react";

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
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  toastManager,
} from "@louez/ui";
import {
  ExternalLinkIcon,
  InfoCircleIcon,
  ReviewSolidIcon,
  SuccessSolidIcon,
  UnlinkIcon,
  WarningIcon,
} from "@louez/ui/icons";

import { EmptyIllustration } from "@louez/ui/components/empty-illustration";
import {
  EmptyState,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@louez/ui/components/empty-state";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { apiErrorKey, apiErrorText } from "@/lib/orpc/errors";
import { paymentProcessorsMutations } from "@/lib/queries/payment-processors.queries";
import { stripeAccountMutations } from "@/lib/queries/stripe-account.queries";
import { stripeFinancesQueries } from "@/lib/queries/stripe-finances.queries";
import type { ConnectedAccountFinances } from "@/lib/stripe/connected-account-finances";

import { StripeBalanceCard } from "./stripe-balance-card";
import { StripePayoutList } from "./stripe-payout-list";
import { StripePayoutsDrawer } from "./stripe-payouts-drawer";
import { useAuthSession } from "@/hooks/use-auth-session";

/** The payouts listed on the page; the drawer holds them all. */
const MAX_PAYOUTS_SHOWN = 3;

interface StripeConnectCardProps {
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean;
  stripeOnboardingComplete: boolean;
  /**
   * Whether the account's Stripe dashboard may be opened from here: not for an account
   * other stores the member does not manage share, nor one Stripe gives no dashboard.
   */
  dashboardOpenable: boolean;
  /** How customers book: shown beside the account, with a way to change it. */
  reservationMode: "payment" | "request";
  defaultCurrency: string;
  /** The account's balance and payouts; null when Stripe could not be read. */
  finances: ConnectedAccountFinances | null;
  /**
   * Other stores the member does not manage share the account: its balance and payouts,
   * the whole account's, are not shown.
   */
  shared: boolean;
  recommended: boolean;
  /** The processor that opens the store's payments instead of Stripe, by its name. */
  usedInstead: string | null;
}

/**
 * The store's Stripe account in one place: its balance drawn as a payment card
 * on the left, its state and actions on the right, then its payouts. Before
 * an account is connected, the card stays blank and the side invites. A rare
 * and destructive move, disconnecting sits in the "…" menu.
 */
export function StripeConnectCard({
  stripeAccountId,
  stripeChargesEnabled,
  stripeOnboardingComplete,
  dashboardOpenable,
  reservationMode,
  defaultCurrency,
  finances,
  shared,
  recommended,
  usedInstead,
}: StripeConnectCardProps) {
  const t = useTranslations("dashboard.settings.payments");
  const tProcessors = useTranslations("dashboard.settings.payments.processors");
  const tFinances = useTranslations("dashboard.settings.payments.finances");
  const tFlow = useTranslations("dashboard.settings.payments.flowExplanation.modes");
  const tWarning = useTranslations(
    "dashboard.settings.payments.flowExplanation.warnings.noStripeWithPayment",
  );
  const tRules = useTranslations("dashboard.settings.reservationSettings");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [isDisconnectOpen, setIsDisconnectOpen] = useState(false);

  const [isConnecting, setIsConnecting] = useState(false);
  const startAuthSession = useAuthSession();
  const onboarding = useMutation(stripeAccountMutations.openOnboarding());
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
  const dashboard = useMutation(stripeAccountMutations.openDashboard());
  const disconnection = useMutation(stripeAccountMutations.disconnect());
  const backToStripe = useMutation({
    ...paymentProcessorsMutations.choose(),
    onSuccess: () => {
      toastManager.add({
        title: tProcessors("toasts.chosen", { name: "Stripe" }),
        type: "success",
      });
      router.refresh();
    },
    onError: (error) => toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
  });

  const isConnected = !!stripeAccountId;
  const isActive = stripeChargesEnabled && stripeOnboardingComplete;

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      const { url } = await onboarding.mutateAsync({});
      // The Louez app runs Stripe in a browser session; a browser simply goes there.
      const outcome = await startAuthSession(url);
      // Still here: the page shows the setup left midway.
      if (outcome === "cancelled" || outcome === "failed") router.refresh();
    } catch (error) {
      toastManager.add({
        title: apiErrorText(error, tErrors, "stripe.onboardingFailed"),
        type: "error",
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSync = () => syncMutation.mutate({});

  const handleOpenDashboard = async () => {
    try {
      const { url } = await dashboard.mutateAsync({});
      window.open(url, "_blank");
    } catch (error) {
      toastManager.add({ title: apiErrorText(error, tErrors), type: "error" });
    }
  };

  const handleDisconnect = async () => {
    try {
      await disconnection.mutateAsync({});
      toastManager.add({ title: t("disconnected"), type: "success" });
      router.refresh();
    } catch (error) {
      toastManager.add({ title: apiErrorText(error, tErrors), type: "error" });
    }
  };

  // Opened from the "…" menu: a menu item cannot hold the dialog itself.
  const disconnectDialog = (
    <AlertDialog open={isDisconnectOpen} onOpenChange={setIsDisconnectOpen}>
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

  const moreMenu = (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={<Button variant="outline" size="icon" aria-label={tCommon("actions")} />}
            />
          }
        >
          <MoreHorizontal className="size-4" />
        </TooltipTrigger>
        <TooltipContent>{tCommon("actions")}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuItem variant="destructive" onClick={() => setIsDisconnectOpen(true)}>
          <UnlinkIcon />
          {t("disconnect")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const syncButton = (
    <Button variant="outline" onClick={handleSync} isPending={syncMutation.isPending}>
      <RefreshCw data-slot="icon" />
      {t("sync")}
    </Button>
  );

  // The store's own currency first on the card.
  const balances =
    isActive && !shared && finances
      ? finances.balances.length
        ? [...finances.balances].sort(
            (left, right) =>
              Number(right.currency.toUpperCase() === defaultCurrency.toUpperCase()) -
              Number(left.currency.toUpperCase() === defaultCurrency.toUpperCase()),
          )
        : [{ currency: defaultCurrency, availableAmount: 0, pendingAmount: 0 }]
      : null;

  // Out of reach: shared with stores the member does not manage, or Stripe
  // could not be read. The card turns grey and says why beside it.
  const outOfReach = isActive && (shared || !finances);
  const shownPayouts = finances?.payouts.slice(0, MAX_PAYOUTS_SHOWN) ?? [];
  const hasMorePayouts =
    !!finances && (finances.payouts.length > MAX_PAYOUTS_SHOWN || !!finances.payoutsNextCursor);

  return (
    <SettingsSection>
      <div className="grid min-w-0 gap-xl @lg/section:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] @lg/section:items-center @lg/section:gap-xxl">
        <StripeBalanceCard balances={balances} tone={outOfReach ? "muted" : "brand"} />

        <div className="min-w-0 space-y-l">
          <div className="flex flex-wrap items-center gap-m">
            <h3 className="text-body-l font-heavy">{t("stripeConnect")}</h3>
            {recommended && !isConnected && (
              <Badge variant="secondary">{tProcessors("recommended")}</Badge>
            )}
            {isConnected && (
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
            )}
          </div>

          {!isConnected ? (
            <p className="text-muted-foreground max-w-prose text-body-m">
              {t("notConnectedDescription")}
            </p>
          ) : isActive ? (
            <>
              {/* How customers book, which the account serves: changed in
                  the booking rules. Another processor in use serves it instead. */}
              {usedInstead ? (
                <p className="text-muted-foreground max-w-prose text-body-m">
                  {tProcessors("stripeNotUsed", { name: usedInstead })}
                </p>
              ) : (
                <p className="text-muted-foreground max-w-prose text-body-m">
                  <span className="text-foreground font-medium">
                    {reservationMode === "payment" ? tFlow("instant") : tFlow("request")}
                  </span>{" "}
                  ·{" "}
                  {reservationMode === "payment"
                    ? tRules("modePaymentDescription")
                    : tRules("modeRequestDescription")}
                  {" · "}
                  <Link
                    href="/dashboard/settings/reservations"
                    className="text-foreground underline underline-offset-4"
                  >
                    {tCommon("edit")}
                  </Link>
                </p>
              )}
              {outOfReach && (
                <p className="text-muted-foreground flex max-w-prose items-start gap-s text-body-s">
                  {shared ? (
                    <InfoCircleIcon className="text-info-ink mt-xxs size-4 shrink-0" />
                  ) : (
                    <WarningIcon className="text-warning-ink mt-xxs size-4 shrink-0" />
                  )}
                  {shared ? t("sharedAccount") : tFinances("unavailable")}
                </p>
              )}
            </>
          ) : (
            // Unfinished: what is missing, and what it costs while instant
            // payment is on.
            <Alert variant="warning">
              <WarningIcon />
              <AlertDescription>
                {t("incompleteDescription")}
                {/* "Customers can't book" only when Stripe really refuses charges:
                    an unfinished onboarding with charges on still takes payments. */}
                {reservationMode === "payment" &&
                  !stripeChargesEnabled &&
                  ` ${tWarning("description")}`}
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap gap-m">
            {!isConnected ? (
              <Button onClick={handleConnect} isPending={isConnecting}>
                {t("connectStripe")}
              </Button>
            ) : isActive ? (
              <>
                {usedInstead && (
                  <Button
                    onClick={() => backToStripe.mutate({ processor: "stripe_connect" })}
                    isPending={backToStripe.isPending}
                  >
                    {tProcessors("useStripe")}
                  </Button>
                )}
                {dashboardOpenable && (
                  <Button
                    variant="outline"
                    onClick={handleOpenDashboard}
                    isPending={dashboard.isPending}
                  >
                    <ExternalLinkIcon className="mr-m h-4 w-4" />
                    {t("openDashboard")}
                  </Button>
                )}
                {syncButton}
                {moreMenu}
              </>
            ) : (
              <>
                <Button onClick={handleConnect} isPending={isConnecting}>
                  {t("completeSetup")}
                </Button>
                {syncButton}
                {moreMenu}
              </>
            )}
          </div>
        </div>
      </div>

      {isActive && !shared && finances && (
        <SettingsRow
          layout="stack"
          label={tFinances("payoutsTitle")}
          description={finances.payouts.length > 0 ? tFinances("payoutsDescription") : undefined}
        >
          {finances.payouts.length === 0 ? (
            // Nothing paid out yet: the standard empty state, not a bare line.
            <EmptyState className="gap-xl">
              <EmptyStateMedia className="max-w-full">
                <EmptyIllustration variant="requests" className="animate-enter" />
              </EmptyStateMedia>
              <EmptyStateContent className="flex max-w-sm flex-col items-center gap-s space-y-zero">
                <EmptyStateTitle>{tFinances("noPayoutsTitle")}</EmptyStateTitle>
                <EmptyStateDescription>{tFinances("noPayoutsDescription")}</EmptyStateDescription>
              </EmptyStateContent>
            </EmptyState>
          ) : (
            <>
              {/* The latest few; the rest, with every detail, in the drawer. */}
              <StripePayoutList payouts={shownPayouts} />
              <p className="text-muted-foreground max-w-prose text-body-m">
                {tFinances("paidHelp")}
              </p>
            </>
          )}
          {hasMorePayouts ? (
            <StripePayoutsDrawer
              initialPage={{ items: finances.payouts, nextCursor: finances.payoutsNextCursor }}
            />
          ) : null}
        </SettingsRow>
      )}

      {isConnected && disconnectDialog}
    </SettingsSection>
  );
}
