"use client";

import { useMemo, useState, useTransition } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useFormatter, useTranslations } from "next-intl";

import type { MarketplaceChannelState } from "@louez/api/services";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPanel,
  AlertDialogTitle,
  Badge,
  Button,
  Switch,
  toastManager,
} from "@louez/ui";
import {
  ArrowRightIcon,
  CheckIcon,
  ExternalLinkIcon,
  InfoCircleIcon,
  StoreIcon,
} from "@louez/ui/icons";
import { cn } from "@louez/utils";
import { MarketplaceCohortNotice } from "@/components/dashboard/marketplace-cohort-notice";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { ReeentLogo } from "@/components/shared/reeent-logo";

import { disableMarketplaceChannel, enableMarketplaceChannel } from "./actions";
import { PublicationChecklistDialog } from "./publication-checklist-dialog";
import { SalesChannelRow } from "./sales-channel-row";
import { useServiceErrorToast } from "./use-service-error-toast";

type ChannelStatus = NonNullable<MarketplaceChannelState["channel"]>["status"];

type MarketplaceChannelFormProps = {
  channelState: MarketplaceChannelState;
  /** Seats left in the "Offre reeent à vie" launch cohort (ADR 010). */
  cohortRemaining: number;
  storefrontUrl: string;
};

/** Each benefit's measure: from `sm` the two sit side by side as balanced lines. */
const MARKETPLACE_BENEFITS = [
  { key: "visibility", className: "max-w-[300px]" },
  { key: "seo", className: "max-w-[380px]" },
] as const;

const DISABLE_CONSEQUENCES = ["search", "redirect", "links"] as const;

const STATUS_VARIANT: Record<ChannelStatus, "warning" | "pending" | "success" | "expired"> = {
  setup_required: "warning",
  pending: "pending",
  published: "success",
  paused: "expired",
  disabled: "expired",
};

export const MarketplaceChannelForm = ({
  channelState,
  cohortRemaining,
  storefrontUrl,
}: MarketplaceChannelFormProps) => {
  const t = useTranslations("dashboard.settings.salesChannels");
  const format = useFormatter();
  const router = useRouter();
  const notifyError = useServiceErrorToast();
  const [isPending, startTransition] = useTransition();
  const [disableDialogOpen, setDisableDialogOpen] = useState(false);

  const { channel, checklist } = channelState;
  const isEnabled = channel?.enabledByOwner === true;

  const statusReasonText = useMemo(() => {
    const reason = channel?.statusReason;
    if (!reason || reason === "default_publication") {
      return null;
    }
    if (reason === "disabled_by_owner") {
      return t("status.reason.disabledByOwner");
    }
    if (reason === "search_indexing_disabled") {
      return t("status.reason.searchIndexingDisabled");
    }
    if (reason.startsWith("missing:")) {
      return t("status.reason.missing");
    }

    return reason;
  }, [channel?.statusReason, t]);

  const handleEnable = (acceptTerms: boolean) => {
    startTransition(async () => {
      const result = await enableMarketplaceChannel({ acceptTerms });
      if ("error" in result) {
        notifyError(result.error);
        return;
      }

      toastManager.add({
        title: acceptTerms ? t("toasts.termsAccepted") : t("toasts.enabled"),
        type: "success",
      });
      router.refresh();
    });
  };

  const handleDisable = () => {
    startTransition(async () => {
      const result = await disableMarketplaceChannel();
      if ("error" in result) {
        notifyError(result.error);
        return;
      }

      toastManager.add({ title: t("toasts.disabled"), type: "success" });
      router.refresh();
    });
  };

  return (
    <section className="min-w-0 space-y-4">
      <ul className="space-y-3">
        <SalesChannelRow
          icon={<DashboardIconTile icon={StoreIcon} />}
          name={t("channels.storefront.name")}
          badge={<Badge variant="tertiary">{t("channels.storefront.alwaysOn")}</Badge>}
          description={t("channels.storefront.description")}
          aside={
            <>
              <Button
                size="sm"
                variant="ghost"
                className="max-sm:hidden"
                render={<Link href="/online-store/identity" />}
              >
                {t("channels.storefront.customizeAction")}
                <ArrowRightIcon className="size-4" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                render={<a href={storefrontUrl} target="_blank" rel="noreferrer" />}
              >
                <ExternalLinkIcon className="size-4" />
                {t("channels.storefront.viewAction")}
              </Button>
            </>
          }
        />
        {/* reeent's card in reeent's look, kept in the app's type so it stays part of Louez:
            its logo as the name, the Lueur accent, an ink switch when on. */}
        <li className="bg-card flex min-w-0 flex-col gap-4 rounded-xl border px-4 pt-[18px] pb-4 shadow-xs sm:px-[22px] sm:pt-[22px] sm:pb-5">
          <div className="flex items-center gap-3">
            <h4 className="flex-none">
              <ReeentLogo className="block h-[19px] w-[83.4px] sm:h-[22px] sm:w-[96.6px]" />
            </h4>
            <span className="bg-lueur-50 text-lueur-800 ring-lueur-200 dark:bg-lueur-500/15 dark:text-lueur-300 dark:ring-lueur-500/30 inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold ring-1 ring-inset">
              <span aria-hidden="true" className="bg-lueur-500 size-1.5 rounded-full" />
              {t("channels.marketplace.recommended")}
            </span>
            <Switch
              aria-label={t("channels.marketplace.enableLabel")}
              className="data-checked:bg-foreground ms-auto h-6 w-10 p-[3px] [--thumb-size:20px] sm:[--thumb-size:20px]"
              checked={isEnabled}
              // A store hidden from search engines cannot turn the channel on: the notice below says why.
              disabled={isPending || (!isEnabled && !checklist.searchIndexingAllowed)}
              onCheckedChange={(checked) => {
                if (checked) {
                  handleEnable(false);
                  return;
                }
                setDisableDialogOpen(true);
              }}
            />
          </div>

          <p className="text-muted-foreground text-[14.5px] leading-normal">
            {t("channels.marketplace.description")}
          </p>

          {/* The benefits stay once the channel is on: they say what it keeps bringing. */}
          <ul className="text-foreground/80 flex flex-col gap-2 text-[13.5px] leading-[1.45] sm:flex-row sm:gap-7">
            {MARKETPLACE_BENEFITS.map((benefit) => (
              <li key={benefit.key} className={cn("flex gap-2", benefit.className)}>
                <CheckIcon className="text-lueur-600 dark:text-lueur-400 mt-0.5 size-4 shrink-0" />
                <span>{t(`channels.marketplace.benefits.${benefit.key}`)}</span>
              </li>
            ))}
          </ul>

          {/* A store hidden from search engines is never listed: the way back is in the editor. */}
          {!checklist.searchIndexingAllowed && (
            <Alert variant="info">
              <InfoCircleIcon />
              <AlertDescription>{t("searchIndexingNotice.description")}</AlertDescription>
              <AlertAction>
                <Button size="sm" variant="outline" render={<Link href="/online-store/seo" />}>
                  {t("searchIndexingNotice.action")}
                </Button>
              </AlertAction>
            </Alert>
          )}

          {/* The waiver is the reason to publish, and once earned the reason to stay. */}
          <MarketplaceCohortNotice
            lifetimeFeeWaiverAt={channel?.lifetimeFeeWaiverAt ?? null}
            cohortRank={channel?.cohortRank ?? null}
            remaining={cohortRemaining}
          />

          {channel && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[13.5px]">
              <Badge variant={STATUS_VARIANT[channel.status]}>
                {t(`status.values.${channel.status}`)}
              </Badge>
              {channel.publishedAt && (
                <span className="text-muted-foreground">
                  {t("status.publishedAt", {
                    date: format.dateTime(new Date(channel.publishedAt), { dateStyle: "medium" }),
                  })}
                </span>
              )}
              {statusReasonText && (
                <span className="text-muted-foreground">{statusReasonText}</span>
              )}
              {isEnabled && !checklist.complete && (
                <PublicationChecklistDialog
                  checklist={checklist}
                  termsAcceptedAt={channel.termsAcceptedAt ?? null}
                  isPending={isPending}
                  onAcceptTerms={() => handleEnable(true)}
                />
              )}
            </div>
          )}
        </li>
      </ul>

      <AlertDialog open={disableDialogOpen} onOpenChange={setDisableDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("disable.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("disable.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogPanel>
            <ul className="text-muted-foreground space-y-2 text-sm">
              {DISABLE_CONSEQUENCES.map((consequence) => (
                <li key={consequence} className="flex items-start gap-2">
                  <ArrowRightIcon className="mt-0.5 size-4 shrink-0" />
                  <span>{t(`disable.consequences.${consequence}`)}</span>
                </li>
              ))}
            </ul>
          </AlertDialogPanel>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              {t("disable.cancel")}
            </AlertDialogClose>
            <AlertDialogClose render={<Button variant="destructive" />} onClick={handleDisable}>
              {t("disable.confirm")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
};
