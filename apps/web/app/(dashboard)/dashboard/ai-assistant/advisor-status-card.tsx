"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Card, CardPanel } from "@louez/ui";
import { ExternalLinkIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { AiCreditsMeter } from "@/components/dashboard/ai-credits/ai-credits-meter";
import { aiCreditsLevel } from "@/components/dashboard/ai-credits/util.ai-credits";
import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import { resolveAdvisorMascotState, type AdvisorStatus } from "./advisor-form-state";

interface AdvisorStatusCardProps {
  status: AdvisorStatus;
  storefrontUrl: string;
  /** The "enable" switch: a form field, so the form renders it. */
  toggle: ReactNode;
  className?: string;
}

const LINK_CLASS =
  "text-primary-ink hover:text-primary focus-visible:ring-ring/50 inline-flex items-center gap-1 rounded-sm font-medium outline-none focus-visible:ring-[3px]";

/**
 * Whether the advisor is on the storefront right now, in one line: the mascot
 * carries the state (and the credit level), one sentence names it, the switch
 * pauses it. The credit meter only shows up when the balance runs low.
 */
export const AdvisorStatusCard = ({
  status,
  storefrontUrl,
  toggle,
  className,
}: AdvisorStatusCardProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor");
  const tPages = useTranslations("dashboard.aiAssistant.pages");
  const tChannels = useTranslations("dashboard.settings.salesChannels");
  const { data: balance } = useQuery(aiCreditsQueries.balance());

  const mascotState = resolveAdvisorMascotState(status, balance?.enabled ? balance : null);
  const level = balance?.enabled ? aiCreditsLevel(balance.totalCredits) : "ok";
  const creditsAlert = level === "low" || level === "empty";

  return (
    <Card className={cn("min-w-0", className)}>
      <CardPanel className="space-y-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <AiMascot role="advisor" state={mascotState} size={44} />
          <div className="min-w-0 flex-1 space-y-0.5" aria-live="polite">
            {status === "pending" ? (
              <p className="text-sm">
                {t.rich("status.pending", {
                  b: (chunks) => <span className="block font-semibold">{chunks}</span>,
                })}
              </p>
            ) : (
              <>
                <p className="flex items-center gap-2 font-semibold">
                  <span
                    aria-hidden
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      status === "live" ? "bg-success" : "bg-muted-foreground/50",
                    )}
                  />
                  {status === "live" ? t("status.online") : tChannels("status.values.paused")}
                </p>
                {status === "live" ? (
                  <p className="flex flex-wrap items-center gap-x-1.5 text-sm">
                    <a href={storefrontUrl} target="_blank" rel="noreferrer" className={LINK_CLASS}>
                      {tChannels("channels.storefront.viewAction")}
                      <ExternalLinkIcon className="size-3.5" aria-hidden />
                    </a>
                    <span aria-hidden className="text-muted-foreground">
                      ·
                    </span>
                    <Link href="/dashboard/ai-assistant/conversations" className={LINK_CLASS}>
                      {tPages("conversations.title")}
                    </Link>
                  </p>
                ) : (
                  <p className="text-muted-foreground text-sm">{t("status.paused")}</p>
                )}
              </>
            )}
          </div>
          {toggle}
        </div>

        {creditsAlert && <AiCreditsMeter usage="advisor" />}
      </CardPanel>
    </Card>
  );
};
