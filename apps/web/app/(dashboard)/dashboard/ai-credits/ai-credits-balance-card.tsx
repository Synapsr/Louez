"use client";

import { useEffect, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ImagePlus, MessagesSquare, PhoneCall } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge, Card, CardPanel } from "@louez/ui";
import { cn } from "@louez/utils";

import { AiMascot, type AiMascotState } from "@/components/dashboard/ai-mascot/ai-mascot";
import {
  aiCreditsLevel,
  creditsEquivalent,
  formatCredits,
  type AiCreditsLevel,
} from "@/components/dashboard/ai-credits/util.ai-credits";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import { RechargeButton } from "./recharge-button";

/** How long the mascot celebrates a recharge before showing the balance again. */
const CELEBRATION_MS = 2400;

const MASCOT_STATE: Record<AiCreditsLevel, AiMascotState> = {
  unlimited: "idle",
  ok: "idle",
  low: "tired",
  empty: "empty",
};

interface AiCreditsBalanceCardProps {
  /** The balance as the page was rendered; the live read replaces it. */
  balance: {
    totalCredits: number | null;
    monthlyIncludedCredits: number | null;
    monthlyRemainingCredits: number | null;
    prepaidCredits: number;
  };
  /** A pack was bought once: the wallet is no longer a newcomer's. */
  hasPurchased: boolean;
  /** Never bought nor spent a credit (as rendered): a zero is not a warning. */
  isNewcomer: boolean;
  /** Back from a successful Stripe payment (`?topup=success`). */
  justRecharged: boolean;
  canTopup: boolean;
  /** Credits per enhanced photo and per call minute (0 = not billed per unit). */
  photoCredits: number;
  voiceCreditsPerMinute: number;
}

/**
 * The wallet: one balance, read once. The number and its state (Low, Used up),
 * the monthly and prepaid pockets only when they say something the number does
 * not, what the balance still pays for (≈ conversations, photos, call minutes,
 * each with its price: they are "or", not "and"), and the way to recharge.
 *
 * It follows the live balance the sidebar already reads, so a recharge in
 * another tab or a conversation billed meanwhile shows without a reload.
 */
export const AiCreditsBalanceCard = ({
  balance,
  hasPurchased,
  isNewcomer,
  justRecharged,
  canTopup,
  photoCredits,
  voiceCreditsPerMinute,
}: AiCreditsBalanceCardProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tProduct = useTranslations("dashboard.products.form");
  const tVoice = useTranslations("dashboard.settings.aiVoiceAgent.setup");
  const locale = useLocale();
  const { data } = useQuery(aiCreditsQueries.balance());
  const live = data?.enabled ? data : null;

  const { totalCredits, monthlyIncludedCredits, monthlyRemainingCredits, prepaidCredits } =
    live ?? balance;
  const newcomer = live ? !hasPurchased && !live.hasUsedCredits : isNewcomer;
  const level = aiCreditsLevel(totalCredits);
  // A newcomer's wallet is never presented as a problem.
  const shownLevel: AiCreditsLevel = newcomer && level !== "unlimited" ? "ok" : level;

  // The mascot celebrates a successful recharge once, then shows the balance.
  const [celebrating, setCelebrating] = useState(justRecharged);
  useEffect(() => {
    if (!celebrating) return;
    const timer = window.setTimeout(() => setCelebrating(false), CELEBRATION_MS);
    return () => window.clearTimeout(timer);
  }, [celebrating]);

  const credits = (value: number) => formatCredits(value, locale);

  const detail =
    totalCredits === null
      ? prepaidCredits > 0
        ? t("breakdownUnlimited", { prepaid: credits(prepaidCredits) })
        : t("page.totalUnlimitedHint")
      : monthlyIncludedCredits && monthlyIncludedCredits > 0
        ? [
            t("breakdown", {
              monthly: credits(monthlyRemainingCredits ?? 0),
              prepaid: credits(prepaidCredits),
            }),
            t("page.monthlyUsedHint", {
              used: credits(Math.max(0, monthlyIncludedCredits - (monthlyRemainingCredits ?? 0))),
              included: credits(monthlyIncludedCredits),
            }),
          ].join(" · ")
        : t("page.prepaidHint");

  const equivalences =
    totalCredits === null
      ? []
      : [
          {
            key: "conversations",
            icon: MessagesSquare,
            count: creditsEquivalent(totalCredits, 1),
            label: (count: number) => t("conversationsHint", { count }),
            rate: t("topup.rateConversations"),
          },
          {
            key: "photos",
            icon: ImagePlus,
            count: creditsEquivalent(totalCredits, photoCredits),
            label: (count: number) => t("page.equivalentPhotos", { count }),
            rate: tProduct("aiCreditsPerImage", { count: photoCredits }),
          },
          {
            key: "minutes",
            icon: PhoneCall,
            count: creditsEquivalent(totalCredits, voiceCreditsPerMinute),
            label: (count: number) => t("page.equivalentMinutes", { count }),
            rate: tVoice("perMinuteChip", { credits: voiceCreditsPerMinute }),
          },
          // "≈ 0" says nothing the state badge does not: only what the balance still pays for.
        ].filter((item) => item.count !== null && item.count > 0);

  const alert =
    shownLevel === "empty" ? t("emptyBalanceHint") : shownLevel === "low" ? t("lowBalanceHint") : null;

  return (
    <Card className="@container/balance min-w-0">
      <CardPanel className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-start gap-3.5 @md/balance:gap-4">
          <AiMascot
            state={celebrating ? "happy" : MASCOT_STATE[shownLevel]}
            role="none"
            size={56}
            className="mt-0.5"
          />
          <div className="min-w-0 flex-1">
            <p className="text-muted-foreground text-sm font-medium">{t("page.totalTitle")}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <p className="text-muted-foreground text-base font-medium">
                {totalCredits === null ? (
                  <span className="text-foreground text-3xl font-bold tracking-tight">
                    {t("unlimited")}
                  </span>
                ) : (
                  t.rich("page.balanceValue", {
                    count: Math.round(totalCredits * 10) / 10,
                    value: (chunks) => (
                      <span className="text-foreground text-4xl leading-none font-bold tracking-tight tabular-nums">
                        {chunks}
                      </span>
                    ),
                  })
                )}
              </p>
              {shownLevel === "low" && <Badge variant="warning">{t("lowBalance")}</Badge>}
              {shownLevel === "empty" && <Badge variant="failed">{t("emptyBalance")}</Badge>}
            </div>
            <p className="text-muted-foreground mt-1.5 text-xs">{detail}</p>
          </div>
          {canTopup && (
            <RechargeButton
              label={t("recharge")}
              variant={shownLevel === "ok" || shownLevel === "unlimited" ? "outline" : "default"}
              className="hidden shrink-0 @md/balance:inline-flex"
            />
          )}
        </div>

        {alert && (
          <div
            role="status"
            className={cn(
              "flex items-start gap-2.5 rounded-xl px-3.5 py-3 ring-1 ring-inset",
              shownLevel === "empty"
                ? "bg-badge-failed-background/60 ring-badge-failed-foreground/15"
                : "bg-badge-warning-background/60 ring-badge-warning-foreground/15",
            )}
          >
            <AlertTriangle
              className={cn(
                "mt-0.5 size-4 shrink-0",
                shownLevel === "empty"
                  ? "text-badge-failed-foreground"
                  : "text-badge-warning-foreground",
              )}
            />
            <p className="text-foreground/80 min-w-0 flex-1 text-sm leading-relaxed">{alert}</p>
          </div>
        )}

        {equivalences.length > 0 && (
          <ul className="grid gap-2 @lg/balance:grid-cols-3">
            {equivalences.map(({ key, icon: Icon, count, label, rate }) => (
              <li key={key} className="bg-muted/40 flex items-start gap-3 rounded-xl p-3">
                <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
                <div className="min-w-0">
                  <p className="text-sm font-semibold tabular-nums">{label(count ?? 0)}</p>
                  <p className="text-muted-foreground text-xs">{rate}</p>
                </div>
              </li>
            ))}
          </ul>
        )}

        {canTopup && (
          <RechargeButton
            label={t("recharge")}
            variant={shownLevel === "ok" || shownLevel === "unlimited" ? "outline" : "default"}
            className="h-11 w-full @md/balance:hidden"
          />
        )}
      </CardPanel>
    </Card>
  );
};
