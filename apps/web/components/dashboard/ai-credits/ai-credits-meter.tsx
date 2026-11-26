"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { cn } from "@louez/utils";

import {
  openAiCreditsTopup,
  useAiCreditsTopupAvailable,
} from "@/components/dashboard/ai-credits-topup-host";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import { aiCreditsLevel, creditsEquivalent } from "./util.ai-credits";

const CREDITS_PAGE = "/dashboard/ai-credits";

/** What the balance is spent on, from where the meter is shown. */
export type AiCreditsMeterUsage = "advisor" | "voice" | "photos";

export interface AiCreditsMeterProps {
  /** Expresses the balance in this usage (≈ N conversations / minutes of calls). */
  usage?: AiCreditsMeterUsage;
  className?: string;
}

/**
 * The AI-credit balance where the AI works: one compact line (balance, what it
 * still pays for in this page's usage, "Low" / "Used up" state, and the way to
 * the credits page). A plain grey line while the balance is fine; amber when
 * it runs low and red once used up, with "Recharge" opening the page's modal
 * in place when the page has one. Hidden when AI credits are disabled.
 */
export const AiCreditsMeter = ({ usage = "advisor", className }: AiCreditsMeterProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tNav = useTranslations("dashboard.navigation");
  const { data } = useQuery(aiCreditsQueries.balance());
  const canOpenTopup = useAiCreditsTopupAvailable();

  if (!data?.enabled) return null;

  const level = aiCreditsLevel(data.totalCredits);
  const alert = level === "low" || level === "empty";

  const perUnit =
    usage === "voice"
      ? data.voiceCreditsPerMinute
      : usage === "photos"
        ? data.imageEnhanceCredits
        : 1;
  const count = data.totalCredits === null ? null : creditsEquivalent(data.totalCredits, perUnit);
  // "≈ 0" under a positive balance reads as broken: the state badge says it.
  // Photos have no equivalence wording of their own: the balance alone.
  const equivalent =
    count === null || count === 0 || usage === "photos"
      ? null
      : usage === "voice"
        ? t("topup.valueMinutes", { count })
        : t("conversationsHint", { count });

  return (
    <div
      role={alert ? "status" : undefined}
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-2 text-sm",
        alert && "rounded-xl px-3.5 py-2.5 ring-1 ring-inset",
        level === "low" && "bg-badge-warning-background/60 ring-badge-warning-foreground/15",
        level === "empty" && "bg-badge-failed-background/60 ring-badge-failed-foreground/15",
        className,
      )}
    >
      {alert ? (
        <AlertTriangle
          aria-hidden
          className={cn(
            "size-4 shrink-0",
            level === "empty" ? "text-badge-failed-foreground" : "text-badge-warning-foreground",
          )}
        />
      ) : (
        // At rest, the AI's rose: the same as the credits card's gauge.
        <Sparkles
          aria-hidden
          className="size-4 shrink-0 text-[oklch(0.6_0.215_355)] dark:text-[oklch(0.8_0.14_350)]"
        />
      )}
      <p className="text-muted-foreground min-w-[11rem] flex-1">
        <span className="text-foreground font-medium">{tNav("aiCredits")}</span>
        <span aria-hidden> · </span>
        {data.totalCredits === null ? (
          t("unlimited")
        ) : (
          <span className="whitespace-nowrap">
            {t.rich("page.balanceValue", {
              count: Math.round(data.totalCredits * 10) / 10,
              value: (chunks) => (
                <span className="text-foreground font-semibold tabular-nums">{chunks}</span>
              ),
            })}
          </span>
        )}
        {equivalent && (
          <>
            <span aria-hidden> · </span>
            <span className="whitespace-nowrap">{equivalent}</span>
          </>
        )}
      </p>
      {level === "low" && <Badge variant="warning">{t("lowBalance")}</Badge>}
      {level === "empty" && <Badge variant="failed">{t("emptyBalance")}</Badge>}
      {alert ? (
        canOpenTopup ? (
          <Button type="button" size="sm" className="max-sm:h-11" onClick={openAiCreditsTopup}>
            {t("recharge")}
          </Button>
        ) : (
          <Button size="sm" className="max-sm:h-11" render={<Link href={`${CREDITS_PAGE}?recharge=1`} />}>
            {t("recharge")}
          </Button>
        )
      ) : (
        <Link
          href={CREDITS_PAGE}
          className="text-primary-ink hover:text-primary focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-1 rounded-sm font-medium outline-none focus-visible:ring-[3px] sm:min-h-0"
        >
          {t("manage")}
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      )}
    </div>
  );
};
