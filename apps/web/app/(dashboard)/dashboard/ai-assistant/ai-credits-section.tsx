"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, CreditCard, Sparkles, Wallet } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Badge, Button, Input, Switch } from "@louez/ui";
import { cn } from "@louez/utils";

import { AiCreditsTopupModal } from "@/components/dashboard/ai-credits-topup-modal";
import {
  formatCredits,
  LOW_BALANCE_CREDITS,
} from "@/components/dashboard/ai-credits/util.ai-credits";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import type { AiCreditPackage } from "@/lib/plans";
import { aiMutations } from "@/lib/queries/ai.queries";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";

export type AiCreditsHistoryRow = {
  id: string;
  type: "grant" | "topup" | "auto_topup" | "adjustment";
  credits: number;
  amountCents: number;
  currency: string;
  status: "pending" | "completed" | "failed";
  createdAt: string | Date;
};

export type AiCreditsSectionProps = {
  monthlyIncludedCredits: number | null;
  monthlyRemainingCredits: number | null;
  prepaidCredits: number;
  autoTopup: { enabled: boolean; thresholdCredits: number; packIndex: number };
  packages: AiCreditPackage[];
  history: AiCreditsHistoryRow[];
  topupStatus: "success" | "cancelled" | null;
  /** Balance + recharge only, hiding auto-recharge and history (billing page). */
  compact?: boolean;
  /** Where Stripe returns after checkout (defaults to the AI advisor page). */
  returnPath?: string;
  /** Flat voice tariff (credits/min) for the recharge value breakdown. */
  voiceCreditsPerMinute?: number | null;
  /** Monthly number rental in credits for the recharge value breakdown. */
  numberRentalCredits?: number | null;
};

export function AiCreditsSection({
  monthlyIncludedCredits,
  monthlyRemainingCredits,
  prepaidCredits,
  autoTopup,
  packages,
  history,
  topupStatus,
  compact = false,
  returnPath,
  voiceCreditsPerMinute = null,
  numberRentalCredits = null,
}: AiCreditsSectionProps) {
  const t = useTranslations("dashboard.aiCredits");
  const router = useRouter();
  const format = useFormatter();
  const locale = useLocale();
  const fmtCredits = (credits: number) => formatCredits(credits, locale);
  const fmtPrice = (cents: number) =>
    format.number(cents / 100, { style: "currency", currency: "EUR" });
  const [modalOpen, setModalOpen] = useState(false);
  const purchasesAllowed = usePurchasesAllowed();

  const [autoEnabled, setAutoEnabled] = useState(autoTopup.enabled);
  const [autoThreshold, setAutoThreshold] = useState(String(autoTopup.thresholdCredits || ""));
  const [autoPackIndex, setAutoPackIndex] = useState(
    autoTopup.packIndex >= 0 ? autoTopup.packIndex : packages.length ? 0 : -1,
  );
  const autoTopupMutation = useMutation(aiMutations.updateCreditsAutoTopup());
  const [saved, setSaved] = useState(false);

  const isUnlimited = monthlyIncludedCredits === null;
  const hasMonthlyAllowance = monthlyIncludedCredits !== null && monthlyIncludedCredits > 0;
  const totalAvailable = isUnlimited ? null : (monthlyRemainingCredits ?? 0) + prepaidCredits;
  const isLow = totalAvailable !== null && totalAvailable < LOW_BALANCE_CREDITS;
  // No recharge inside the Louez app (lib/native/purchases.ts): the balance stays.
  const canTopup = packages.length > 0 && purchasesAllowed;

  const handleSaveAutoTopup = () => {
    setSaved(false);
    autoTopupMutation.mutate(
      {
        enabled: autoEnabled,
        thresholdCredits: Number(autoThreshold) || 0,
        packIndex: autoPackIndex,
      },
      {
        onSuccess: () => {
          setSaved(true);
          setTimeout(() => setSaved(false), 2500);
          router.refresh();
        },
      },
    );
  };

  return (
    <DashboardSectionCard
      title={t("title")}
      description={t("description")}
      icon={Wallet}
      accent="submitted"
      action={
        isLow && (
          <Badge variant="warning" className="shrink-0">
            {t("lowBalance")}
          </Badge>
        )
      }
      contentClassName="space-y-5"
    >
      <>
        {topupStatus === "success" && (
          <div className="bg-reservation-confirmed-soft/60 text-reservation-confirmed-text ring-reservation-confirmed/15 flex items-center gap-m corner-l px-l py-l text-body-m ring-1 ring-inset">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {t("topupSuccess")}
          </div>
        )}
        {topupStatus === "cancelled" && (
          <div className="bg-muted text-muted-foreground corner-l px-l py-l text-body-m">
            {t("topupCancelled")}
          </div>
        )}

        {/* Balance */}
        <div
          className={cn(
            "flex flex-wrap items-end justify-between gap-xl",
            "corner-l p-xl",
            "bg-muted",
          )}
        >
          <div className="min-w-0">
            <p className="text-display-xs font-heavy text-foreground">
              {isUnlimited ? t("unlimited") : fmtCredits(totalAvailable ?? 0)}
              {!isUnlimited && (
                <span className="ml-s text-body-m font-regular text-muted-foreground">
                  {t("creditsUnit")}
                </span>
              )}
            </p>
            <p className="mt-xs text-body-s text-muted-foreground">
              {isUnlimited
                ? t("breakdownUnlimited", {
                    prepaid: fmtCredits(prepaidCredits),
                  })
                : hasMonthlyAllowance
                  ? t("breakdown", {
                      monthly: fmtCredits(monthlyRemainingCredits ?? 0),
                      prepaid: fmtCredits(prepaidCredits),
                    })
                  : t("breakdownPrepaidOnly", {
                      prepaid: fmtCredits(prepaidCredits),
                    })}
            </p>
            {!isUnlimited && (
              <p className="mt-xxs text-body-s text-muted-foreground">
                {t("conversationsHint", {
                  count: Math.floor(totalAvailable ?? 0),
                })}
              </p>
            )}
          </div>
          {canTopup && (
            <Button type="button" className="max-sm:w-full" onClick={() => setModalOpen(true)}>
              <CreditCard className="mr-m h-4 w-4" />
              {t("recharge")}
            </Button>
          )}
        </div>

        {isLow && (
          <div className="bg-warning/6 ring-warning/15 flex items-start gap-l corner-l px-l py-l ring-1 ring-inset">
            <AlertTriangle className="text-warning mt-xxs h-4 w-4 shrink-0" />
            <p className="text-muted-foreground text-body-s">
              {t(purchasesAllowed ? "lowBalanceHint" : "lowBalanceHintInApp")}
            </p>
          </div>
        )}

        {/* Auto-recharge */}
        {!compact && canTopup && (
          <div className="space-y-l corner-l edge-s p-xl">
            <div className="flex items-start justify-between gap-l">
              <div className="min-w-0">
                <p className="flex items-center gap-m text-body-m font-medium">
                  <Sparkles className="h-4 w-4 text-primary" />
                  {t("autoTopup.title")}
                </p>
                <p className="mt-xxs text-body-s text-muted-foreground">
                  {t("autoTopup.description")}
                </p>
              </div>
              <Switch
                checked={autoEnabled}
                onCheckedChange={(checked) => setAutoEnabled(Boolean(checked))}
              />
            </div>

            {autoEnabled && (
              <div className="space-y-l edge-t-s pt-l">
                <div className="flex flex-col gap-s">
                  <label className="text-body-s font-medium text-muted-foreground">
                    {t("autoTopup.thresholdLabel")}
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={autoThreshold}
                    onChange={(e) => setAutoThreshold(e.target.value)}
                    className="max-w-40"
                  />
                </div>
                <div className="flex flex-col gap-s">
                  <label className="text-body-s font-medium text-muted-foreground">
                    {t("autoTopup.packLabel")}
                  </label>
                  <div className="flex flex-wrap gap-m">
                    {packages.map((pkg, index) => (
                      <button
                        key={`${pkg.credits}-${pkg.priceCents}`}
                        type="button"
                        onClick={() => setAutoPackIndex(index)}
                        className={cn(
                          "corner-m edge-s px-l py-s text-body-s transition-colors",
                          index === autoPackIndex
                            ? "border-primary bg-primary/5 text-primary"
                            : "border-border text-muted-foreground hover:border-primary/30",
                        )}
                      >
                        {t("autoTopup.pack", {
                          credits: pkg.credits,
                          amount: fmtPrice(pkg.priceCents),
                        })}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-body-s text-muted-foreground">{t("autoTopup.cardNote")}</p>
              </div>
            )}

            <div className="flex items-center gap-l pt-xs">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSaveAutoTopup}
                isPending={autoTopupMutation.isPending}
              >
                {t("autoTopup.save")}
              </Button>
              {saved && <span className="text-body-s text-success">{t("autoTopup.saved")}</span>}
            </div>
          </div>
        )}

        {/* History */}
        {!compact && history.length > 0 && (
          <div className="space-y-m">
            <p className="text-body-s font-medium text-muted-foreground">{t("history.title")}</p>
            <div className="divide-y corner-l edge-s">
              {history.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between gap-l px-l py-m text-body-m"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {t(`history.type.${row.type}`)}
                    </p>
                    <p className="text-body-s text-muted-foreground">
                      {format.dateTime(new Date(row.createdAt), {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium text-foreground">
                      +{fmtCredits(row.credits)} {t("creditsUnit")}
                    </p>
                    {row.amountCents > 0 && (
                      <p className="text-body-s text-muted-foreground">
                        {fmtPrice(row.amountCents)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {canTopup && (
          <AiCreditsTopupModal
            open={modalOpen}
            onOpenChange={setModalOpen}
            packages={packages}
            returnPath={returnPath}
            voiceCreditsPerMinute={voiceCreditsPerMinute}
            numberRentalCredits={numberRentalCredits}
          />
        )}
      </>
    </DashboardSectionCard>
  );
}
