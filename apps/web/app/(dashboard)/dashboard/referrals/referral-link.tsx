"use client";

import { Check, ChevronDown, Copy, Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  toastManager,
} from "@louez/ui";
import { ButtonGroup, ButtonGroupSeparator } from "@louez/ui/components/button-group";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

import { SettingsSection } from "@/components/dashboard/settings-section";
import { SocialNetworkIcon } from "@/components/shared/social-network-icon";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  referralAnalyticsBaseProperties,
  referralAnalyticsEvents,
} from "@/lib/referral/analytics-events";
import { formatCurrency } from "@/lib/utils";

import type { ReferralStats } from "./actions";

interface ReferralLinkProps {
  storeId: string;
  referralUrl: string;
  referrerReward: number;
  referredReward: number;
  rewardKind: "free_reservations" | "invoice_credit";
  rewardValueCents: number;
  currency: string;
  stats: ReferralStats;
}

/**
 * The referral programme in one card: what a referral earns, the link to
 * share, and what it has brought so far.
 */
export const ReferralLink = ({
  storeId,
  referralUrl,
  referrerReward,
  referredReward,
  rewardKind,
  rewardValueCents,
  currency,
  stats,
}: ReferralLinkProps) => {
  const t = useTranslations("dashboard.referrals.link");
  const tStats = useTranslations("dashboard.referrals.stats");
  const { intl: formatLocale } = useFormatLocale();
  const posthog = usePostHog();

  const money = (cents: number, code: string) =>
    formatCurrency(cents / 100, code.toUpperCase(), formatLocale);
  const rewardValue = money(rewardValueCents, currency);
  const isCredit = rewardKind === "invoice_credit";

  const analyticsProperties = {
    ...referralAnalyticsBaseProperties,
    placement: "dashboard_referrals",
    referrer_store_id: storeId,
    reward_kind: rewardKind,
    referrer_reward_free_reservations: referrerReward,
    referred_reward_free_reservations: referredReward,
    reward_value_cents: rewardValueCents,
    currency,
  };

  // The hidden-textarea fallback stays on: some webviews still refuse the Clipboard API.
  const { copy, copied } = useCopyToClipboard({
    legacyFallback: true,
    onCopy: () => {
      posthog.capture(referralAnalyticsEvents.linkCopied, analyticsProperties);
      toastManager.add({ title: t("linkCopied"), type: "success" });
    },
    onError: () => {
      posthog.capture(referralAnalyticsEvents.linkCopyFailed, analyticsProperties);
      toastManager.add({ title: t("linkCopyFailed"), type: "error" });
    },
  });

  // What the programme gives decides the figures: euros on the invoice, or
  // free reservations (then what is left of them too).
  // Free reservations also say what they are worth, earned and still to use (prod).
  const figures: { label: string; value: string | number; hint?: string }[] = [
    { label: tStats("totalReferrals"), value: stats.total },
    { label: tStats("qualified"), value: stats.qualified },
    ...(isCredit
      ? [{ label: tStats("earnedCredit"), value: money(stats.rewardValueCents, stats.currency) }]
      : [
          {
            label: tStats("freeReservationsEarned"),
            value: stats.freeReservationsEarned,
            hint: tStats("valueEarned", { value: money(stats.rewardValueCents, stats.currency) }),
          },
          {
            label: tStats("remainingTitle"),
            value: stats.freeReservationsRemaining,
            hint: tStats("valueRemaining", {
              value: money(stats.freeReservationsRemainingValueCents, stats.currency),
            }),
          },
        ]),
  ];

  // The message a referrer sends, with the link: the same in every channel.
  const message = t("share.message", { url: referralUrl });
  const encoded = encodeURIComponent(referralUrl);
  const shareChannels = [
    {
      id: "whatsapp",
      label: "WhatsApp",
      href: `https://wa.me/?text=${encodeURIComponent(message)}`,
      icon: <SocialNetworkIcon network="whatsapp" className="size-4 text-[#25D366]" />,
    },
    {
      id: "email",
      label: t("share.email"),
      href: `mailto:?subject=${encodeURIComponent(t("share.subject"))}&body=${encodeURIComponent(message)}`,
      icon: <Mail aria-hidden="true" className="size-4" />,
    },
    {
      id: "linkedin",
      label: "LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encoded}`,
      icon: <SocialNetworkIcon network="linkedin" className="size-4 text-[#0A66C2]" />,
    },
    {
      id: "facebook",
      label: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encoded}`,
      icon: <SocialNetworkIcon network="facebook" className="size-4 text-[#1877F2]" />,
    },
  ];

  return (
    <SettingsSection>
      <div className="min-w-0 space-y-xl">
        <div className="space-y-xs">
          <h2 className="text-display-xxs font-heavy text-balance">
            {isCredit
              ? t("headlineCredit", { rewardValue })
              : t("headlineReservations", { count: referrerReward })}
          </h2>
          <p className="text-muted-foreground text-body-m">
            {isCredit ? t("creditedInvoice") : t("creditedReservations", { rewardValue })}
          </p>
        </div>

        <div className="flex flex-col gap-m @md/section:flex-row">
          {/* Centred: the field takes the button's height, its text sits in the middle. */}
          <Input
            size="lg"
            value={referralUrl}
            readOnly
            aria-label={t("inputLabel")}
            onFocus={(event) => event.currentTarget.select()}
            className="min-w-0 flex-1 items-center"
          />
          {/* Copy, and a chevron for the channels, the way the header's
              « New reservation » opens its other creations. */}
          <ButtonGroup className="shrink-0">
            {/* The button confirms the copy for two seconds, not only the passing toast. */}
            <Button size="lg" onClick={() => void copy(referralUrl)} className="flex-1">
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {copied ? t("linkCopied") : t("copyLink")}
            </Button>
            <ButtonGroupSeparator className="bg-primary-hover" />
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="icon-lg" aria-label={t("share.title")} />}>
                <ChevronDown aria-hidden="true" className="size-4 opacity-90" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                {shareChannels.map((channel) => (
                  <DropdownMenuItem
                    key={channel.id}
                    render={
                      <a
                        href={channel.href}
                        target={channel.id === "email" ? undefined : "_blank"}
                        rel="noopener noreferrer"
                      />
                    }
                    onClick={() =>
                      posthog.capture(referralAnalyticsEvents.linkShared, {
                        ...analyticsProperties,
                        channel: channel.id,
                      })
                    }
                  >
                    {channel.icon}
                    {channel.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </ButtonGroup>
        </div>

        <dl className="flex flex-wrap gap-x-xxl gap-y-l">
          {figures.map((figure) => (
            <div key={figure.label} className="flex flex-col">
              <dt className="text-muted-foreground order-2 text-body-s">{figure.label}</dt>
              <dd className="order-1 text-body-xl font-heavy tabular-nums">{figure.value}</dd>
              {figure.hint && (
                <dd className="text-muted-foreground order-3 text-body-s tabular-nums">
                  {figure.hint}
                </dd>
              )}
            </div>
          ))}
        </dl>
      </div>
    </SettingsSection>
  );
};
