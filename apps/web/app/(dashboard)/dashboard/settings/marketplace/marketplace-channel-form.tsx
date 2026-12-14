"use client";

import { useMemo, useState, useTransition } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { PowerOffIcon } from "lucide-react";
import { useTranslations } from "next-intl";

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
  AlertDialogIcon,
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
import {
  MarketplaceCohortNotice,
  MarketplaceLifetimeBadge,
} from "@/components/dashboard/marketplace-cohort-notice";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { ReeentMark } from "@/components/shared/reeent-mark";
import { ReeentWordmark } from "@/components/shared/reeent-wordmark";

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
  /** The store's favicon, drawn as its channel's mark when it has one. */
  storeFaviconUrl: string | null;
  /** The store's public page on reeent, once its listing is published. */
  listingUrl: string | null;
};

const MARKETPLACE_BENEFITS = ["visibility", "seo"] as const;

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
  storeFaviconUrl,
  listingUrl,
}: MarketplaceChannelFormProps) => {
  const t = useTranslations("dashboard.settings.salesChannels");
  const router = useRouter();
  const notifyError = useServiceErrorToast();
  const [isPending, startTransition] = useTransition();
  const [disableDialogOpen, setDisableDialogOpen] = useState(false);
  // A favicon that fails to load falls back to the generic store icon.
  const [faviconFailed, setFaviconFailed] = useState(false);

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
    <>
      {/* One card, one row per channel: the list reads like every other settings page. */}
      <SettingsSection className="min-w-0">
        <ul className="divide-border/70 divide-y *:py-xxl *:first:pt-zero *:last:pb-zero">
          <SalesChannelRow
            icon={
              // The store's own favicon, full-bleed like reeent's mark beside it.
              storeFaviconUrl && !faviconFailed ? (
                <img
                  src={storeFaviconUrl}
                  alt=""
                  className="ring-border size-9 corner-m object-cover ring-1"
                  onError={() => setFaviconFailed(true)}
                />
              ) : (
                <DashboardIconTile icon={StoreIcon} />
              )
            }
            name={t("channels.storefront.name")}
            badge={<Badge variant="tertiary">{t("channels.storefront.alwaysOn")}</Badge>}
            description={t("channels.storefront.description")}
            actions={
              <>
                <Button
                  size="sm"
                  variant="outline"
                  render={<a href={storefrontUrl} target="_blank" rel="noreferrer" />}
                >
                  <ExternalLinkIcon className="size-4" aria-hidden />
                  {t("channels.storefront.viewAction")}
                </Button>
                <Button size="sm" variant="ghost" render={<Link href="/online-store/identity" />}>
                  {t("channels.storefront.customizeAction")}
                  <ArrowRightIcon className="size-4" aria-hidden />
                </Button>
              </>
            }
          />
          <SalesChannelRow
            icon={<ReeentMark className="size-9 corner-m" />}
            name={<ReeentWordmark>reeent</ReeentWordmark>}
            badge={
              // A member has nothing left to be sold on: its perk replaces the pitch.
              channel?.lifetimeFeeWaiverAt ? (
                <MarketplaceLifetimeBadge
                  lifetimeFeeWaiverAt={channel.lifetimeFeeWaiverAt}
                  cohortRank={channel.cohortRank ?? null}
                />
              ) : (
                <Badge variant="default">{t("channels.marketplace.recommended")}</Badge>
              )
            }
            description={t("channels.marketplace.description")}
            // Like the storefront's « View my store »: the listing, once it is live.
            actions={
              listingUrl ? (
                <Button
                  size="sm"
                  variant="outline"
                  render={<a href={listingUrl} target="_blank" rel="noreferrer" />}
                >
                  <ExternalLinkIcon className="size-4" aria-hidden />
                  {t("channels.marketplace.viewAction")}
                </Button>
              ) : undefined
            }
            aside={
              <Switch
                aria-label={t("channels.marketplace.enableLabel")}
                className="data-checked:bg-reeent"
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
            }
          >
            {/* The benefits are the pitch: they matter while the channel is off. */}
            {!isEnabled && (
              <ul className="space-y-s">
                {MARKETPLACE_BENEFITS.map((benefit) => (
                  <li
                    key={benefit}
                    className="text-muted-foreground flex items-start gap-m text-body-m"
                  >
                    <CheckIcon className="text-reeent mt-xxs size-4 shrink-0" />
                    <span>{t(`channels.marketplace.benefits.${benefit}`)}</span>
                  </li>
                ))}
              </ul>
            )}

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

            {/* The seats left are a reason to publish; once earned, the waiver is a badge by the name. */}
            <MarketplaceCohortNotice
              lifetimeFeeWaiverAt={channel?.lifetimeFeeWaiverAt ?? null}
              remaining={cohortRemaining}
            />

            {/* Published is what the switch already says: the status only
                speaks up when the listing is not live (to set up, in review, paused). */}
            {channel && channel.status !== "published" && (
              <div className="flex flex-wrap items-center gap-x-l gap-y-m">
                <Badge variant={STATUS_VARIANT[channel.status]}>
                  {t(`status.values.${channel.status}`)}
                </Badge>
                {statusReasonText && (
                  <span className="text-muted-foreground text-body-m">{statusReasonText}</span>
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
          </SalesChannelRow>
        </ul>
      </SettingsSection>

      <AlertDialog open={disableDialogOpen} onOpenChange={setDisableDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogIcon tone="destructive">
              <PowerOffIcon />
            </AlertDialogIcon>
            <AlertDialogTitle>{t("disable.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("disable.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogPanel>
            <ul className="text-muted-foreground space-y-m text-body-m">
              {DISABLE_CONSEQUENCES.map((consequence) => (
                <li key={consequence} className="flex items-start gap-m">
                  <ArrowRightIcon className="mt-xxs size-4 shrink-0" />
                  <span>{t(`disable.consequences.${consequence}`)}</span>
                </li>
              ))}
            </ul>
          </AlertDialogPanel>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
              {t("disable.cancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button variant="destructive" size="xl" />}
              onClick={handleDisable}
            >
              {t("disable.confirm")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
