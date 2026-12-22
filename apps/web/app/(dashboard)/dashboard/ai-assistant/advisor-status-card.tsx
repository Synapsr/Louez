"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Alert, AlertAction, AlertDescription, Button } from "@louez/ui";
import { ExternalLinkIcon, WarningIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import {
  openAiCreditsTopup,
  useAiCreditsTopupAvailable,
} from "@/components/dashboard/ai-credits-topup-host";
import { aiCreditsLevel } from "@/components/dashboard/ai-credits/util.ai-credits";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import type { AdvisorStatus } from "./advisor-form-state";
import { CreditPurchaseEntry } from "@/components/dashboard/credit-purchase-entry";

const CREDITS_PAGE = "/dashboard/ai-credits";

interface AdvisorStatusCardProps {
  status: AdvisorStatus;
  storefrontUrl: string;
  /** Opens the real advisor in a side panel, with the settings on screen. */
  onTest: () => void;
  /** The "enable" switch: a form field, so the form renders it. */
  toggle: ReactNode;
  className?: string;
}

/**
 * Whether the advisor is on the storefront right now: the state beside its
 * switch, then the button to try it here and two to go and see it at work. The credit balance
 * lives in the sidebar; it only shows here when it runs low.
 */
export const AdvisorStatusCard = ({
  status,
  storefrontUrl,
  onTest,
  toggle,
  className,
}: AdvisorStatusCardProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor");
  const tCredits = useTranslations("dashboard.aiCredits");
  const tPages = useTranslations("dashboard.aiAssistant.pages");
  const tChannels = useTranslations("dashboard.settings.salesChannels");
  const { data: balance } = useQuery(aiCreditsQueries.balance());
  const canOpenTopup = useAiCreditsTopupAvailable();

  const level = balance?.enabled ? aiCreditsLevel(balance.totalCredits) : null;
  const creditsAlert = level === "low" || level === "empty";

  return (
    <div className={cn("min-w-0 space-y-l", className)}>
      <div className="flex items-start gap-l">
        <div className="min-w-0 flex-1 space-y-xs" aria-live="polite">
          {status === "pending" ? (
            <p className="text-body-m">
              {t.rich("status.pending", {
                b: (chunks) => <span className="block text-body-l font-medium">{chunks}</span>,
              })}
            </p>
          ) : (
            <>
              <p className="text-body-l font-medium">
                {status === "live" ? t("status.online") : tChannels("status.values.paused")}
              </p>
              {status === "paused" && (
                <p className="text-muted-foreground text-body-m">{t("status.paused")}</p>
              )}
            </>
          )}
        </div>
        {toggle}
      </div>

      {/* Try it here, then the two places to go and see it at work. */}
      <div className="flex flex-wrap gap-m max-sm:[&>*]:flex-1">
        <Button type="button" onClick={onTest}>
          {t("test.action")}
        </Button>
        {status === "live" && (
          <>
            <Button
              variant="outline"
              render={<a href={storefrontUrl} target="_blank" rel="noreferrer" />}
            >
              {tChannels("channels.storefront.viewAction")}
              <ExternalLinkIcon aria-hidden />
            </Button>
            <Button
              variant="outline"
              render={<Link href="/dashboard/ai-assistant/conversations" />}
            >
              {tPages("conversations.title")}
            </Button>
          </>
        )}
      </div>

      {creditsAlert && (
        <Alert variant={level === "empty" ? "error" : "warning"}>
          <WarningIcon aria-hidden />
          <AlertDescription>
            {level === "empty" ? tCredits("emptyBalance") : tCredits("lowBalance")}
          </AlertDescription>
          <CreditPurchaseEntry>
            <AlertAction>
              {canOpenTopup ? (
                <Button type="button" size="sm" onClick={openAiCreditsTopup}>
                  {tCredits("recharge")}
                </Button>
              ) : (
                <Button size="sm" render={<Link href={`${CREDITS_PAGE}?recharge=1`} />}>
                  {tCredits("recharge")}
                </Button>
              )}
            </AlertAction>
          </CreditPurchaseEntry>
        </Alert>
      )}
    </div>
  );
};
