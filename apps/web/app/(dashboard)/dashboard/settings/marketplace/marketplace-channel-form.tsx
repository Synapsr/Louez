"use client";

import { useMemo, useState, useTransition } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { PowerOffIcon } from "lucide-react";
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
import { cn } from "@louez/utils";

import {
  MarketplaceCohortNotice,
  MarketplaceLifetimeBadge,
} from "@/components/dashboard/marketplace-cohort-notice";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { ReeentLogo } from "@/components/shared/reeent-logo";
import { ReeentSymbol } from "@/components/shared/reeent-symbol";
import { apiErrorText } from "@/lib/orpc/errors";
import { marketplaceMutations } from "@/lib/queries/marketplace.queries";

import { PublicationChecklistDialog } from "./publication-checklist-dialog";
import { SalesChannelRow } from "./sales-channel-row";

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
  storeFaviconUrl,
  listingUrl,
}: MarketplaceChannelFormProps) => {
  const t = useTranslations("dashboard.settings.salesChannels");
  const format = useFormatter();
  const router = useRouter();
  const tErrors = useTranslations("errors");
  const enableChannel = useMutation(marketplaceMutations.enable());
  const disableChannel = useMutation(marketplaceMutations.disable());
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

  const notifyError = (error: unknown) =>
    toastManager.add({ title: apiErrorText(error, tErrors), type: "error" });

  const handleEnable = (acceptTerms: boolean) => {
    startTransition(async () => {
      try {
        await enableChannel.mutateAsync({ acceptTerms });
      } catch (error) {
        notifyError(error);
        return;
      }

      toastManager.add({
        title: acceptTerms ? t("toasts.termsAccepted") : t("toasts.enabled"),
        type: "success",
      });
      startTransition(() => router.refresh());
    });
  };

  const handleDisable = () => {
    startTransition(async () => {
      try {
        await disableChannel.mutateAsync({});
      } catch (error) {
        notifyError(error);
        return;
      }

      toastManager.add({ title: t("toasts.disabled"), type: "success" });
      startTransition(() => router.refresh());
    });
  };

  return (
    <>
      {/* One card, one row per channel: the list reads like every other settings page. */}
      <SettingsSection className="min-w-0">
        <ul className="divide-border/70 divide-y *:py-xxl *:first:pt-zero *:last:pb-zero">
          <SalesChannelRow
            icon={
              // The store's own favicon, framed like reeent's tile beside it.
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
            // reeent's r on white, as its icon tile always is (never on an orange square).
            icon={
              <span className="ring-border flex size-9 shrink-0 items-center justify-center corner-m bg-white ring-1">
                <ReeentSymbol className="size-6" />
              </span>
            }
            // The name is reeent's logo, never typed in a font.
            name={<ReeentLogo className="block h-[19px] w-[83.4px] sm:h-[22px] sm:w-[96.6px]" />}
            badge={
              // A member has nothing left to be sold on: its perk replaces the pitch.
              channel?.lifetimeFeeWaiverAt ? (
                <MarketplaceLifetimeBadge
                  lifetimeFeeWaiverAt={channel.lifetimeFeeWaiverAt}
                  cohortRank={channel.cohortRank ?? null}
                />
              ) : (
                // reeent's look: its Lueur accent on the pill.
                <span className="bg-lueur-50 text-lueur-800 ring-lueur-200 dark:bg-lueur-500/15 dark:text-lueur-300 dark:ring-lueur-500/30 inline-flex h-6 items-center gap-s corner-full px-m text-body-s font-semibold ring-1 ring-inset">
                  <span aria-hidden="true" className="bg-lueur-500 size-1.5 corner-full" />
                  {t("channels.marketplace.recommended")}
                </span>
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
                // An ink switch when on, as reeent draws it.
                className="data-checked:bg-foreground h-6 w-10 p-[3px] [--thumb-size:20px] sm:[--thumb-size:20px]"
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
            {/* The benefits stay once the channel is on: they say what it keeps bringing.
                From `sm` the two sit side by side as balanced lines. */}
            <ul className="text-foreground/80 flex flex-col gap-s text-body-m sm:flex-row sm:gap-xxl">
              {MARKETPLACE_BENEFITS.map((benefit) => (
                <li key={benefit.key} className={cn("flex gap-m", benefit.className)}>
                  <CheckIcon className="text-lueur-600 dark:text-lueur-400 mt-xxs size-4 shrink-0" />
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

            {/* The seats left are a reason to publish; once earned, the waiver is a badge by the name. */}
            <MarketplaceCohortNotice
              lifetimeFeeWaiverAt={channel?.lifetimeFeeWaiverAt ?? null}
              remaining={cohortRemaining}
            />

            {/* The status speaks up when the listing is not live (to set up, in
                review, paused), and also when a published listing's checklist
                broke since (prod showed it whenever something was missing). */}
            {channel && (channel.status !== "published" || (isEnabled && !checklist.complete)) && (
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
            {/* Since when the listing is live (prod). */}
            {channel?.status === "published" && channel.publishedAt && (
              <p className="text-muted-foreground text-body-m">
                {t("status.publishedAt", {
                  date: format.dateTime(new Date(channel.publishedAt), { dateStyle: "medium" }),
                })}
              </p>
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
