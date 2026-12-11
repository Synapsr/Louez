"use client";

import Link from "next/link";

import { useQuery } from "@tanstack/react-query";
import { Gift } from "lucide-react";
import { useTranslations } from "next-intl";

import { Progress } from "@louez/ui";

import { orpc } from "@/lib/orpc/react";

/**
 * Compact sidebar-footer gauge of the store's remaining free reservations, doubling as a
 * CTA to the referral hub (refer to earn more). Self-contained: fetches its own store-scoped
 * summary over oRPC, and stays hidden until it resolves.
 */
export function ReferralSidebarWidget() {
  const t = useTranslations("dashboard.referrals.widget");
  const { data: summary } = useQuery(
    orpc.dashboard.referral.getRewardSummary.queryOptions({ input: {} }),
  );

  if (!summary) return null;

  const remaining = summary.freeReservationsRemaining;
  const granted = summary.freeReservationsGranted;
  const pct = granted > 0 ? Math.min(100, Math.round((remaining / granted) * 100)) : 0;

  if (summary.rewardKind === "invoice_credit") {
    return (
      <Link
        href="/dashboard/settings/referrals"
        className="group bg-card shadow-hairline hover:shadow-hairline-hover block corner-xl px-l py-l transition-shadow"
      >
        <div className="flex items-center gap-s">
          <Gift className="text-foreground/80 h-3.5 w-3.5" />
          <span className="text-foreground/80 text-body-s font-medium">
            {t("creditTitle")}
          </span>
        </div>
        <p className="text-foreground/60 group-hover:text-foreground/80 mt-s text-body-s transition-colors">
          {t("creditCta")}
        </p>
      </Link>
    );
  }

  return (
    <Link
      href="/dashboard/settings/referrals"
      className="group bg-card shadow-hairline hover:shadow-hairline-hover block corner-xl px-l py-l transition-shadow"
    >
      <div className="flex items-center justify-between gap-m">
        <span className="text-foreground/80 flex items-center gap-s text-body-s font-medium">
          <Gift className="text-foreground/80 h-3.5 w-3.5" />
          {t("title")}
        </span>
        <span className="text-foreground text-body-m font-heavy tabular-nums">
          {remaining}
        </span>
      </div>
      <Progress value={pct} size="sm" className="mt-m" />
      <p className="text-foreground/60 group-hover:text-foreground/80 mt-s text-body-s transition-colors">
        {t("cta")}
      </p>
    </Link>
  );
}
