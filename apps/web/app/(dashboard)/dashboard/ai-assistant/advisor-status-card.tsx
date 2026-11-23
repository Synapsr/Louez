"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button, Card, CardPanel } from "@louez/ui";
import { ChatIcon, ExternalLinkIcon } from "@louez/ui/icons";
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
      <CardPanel className="space-y-3 p-4 sm:p-5">
        <div className="flex items-start gap-3">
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
                {status === "paused" && (
                  <p className="text-muted-foreground text-sm">{t("status.paused")}</p>
                )}
              </>
            )}
          </div>
          {toggle}
        </div>

        {status === "live" && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:ps-14">
            <Button
              variant="secondary"
              size="sm"
              className="max-sm:h-10 max-sm:px-2.5"
              render={<a href={storefrontUrl} target="_blank" rel="noreferrer" />}
            >
              <ExternalLinkIcon className="size-4" aria-hidden />
              {tChannels("channels.storefront.viewAction")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="max-sm:h-10 max-sm:px-2.5"
              render={<Link href="/dashboard/ai-assistant/conversations" />}
            >
              <ChatIcon className="size-4" aria-hidden />
              {tPages("conversations.title")}
            </Button>
          </div>
        )}

        {creditsAlert && <AiCreditsMeter usage="advisor" />}
      </CardPanel>
    </Card>
  );
};
