"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Badge, Button, Card, CardPanel } from "@louez/ui";
import { ChatIcon, ExternalLinkIcon } from "@louez/ui/icons";
import type { AiAdvisorMode } from "@louez/types";
import { cn } from "@louez/utils";

import { AiCreditsMeter } from "@/components/dashboard/ai-credits/ai-credits-meter";
import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import { resolveAdvisorMascotState, type AdvisorStatus } from "./advisor-form-state";

const MODE_LABEL_KEYS = {
  optional: "modeOptional",
  recommended: "modeRecommended",
  required: "modeRequired",
} as const;

interface AdvisorStatusCardProps {
  status: AdvisorStatus;
  mode: AiAdvisorMode;
  storefrontUrl: string;
  /** The "enable" switch: a form field, so the form renders it. */
  toggle: ReactNode;
  className?: string;
}

/**
 * Whether the advisor is on the storefront right now: online, not saved yet,
 * or paused. The mascot carries that state (and the credit level), the switch
 * pauses it, and the credit meter says how long it can keep answering.
 */
export const AdvisorStatusCard = ({
  status,
  mode,
  storefrontUrl,
  toggle,
  className,
}: AdvisorStatusCardProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor");
  const tPages = useTranslations("dashboard.aiAssistant.pages");
  const tChannels = useTranslations("dashboard.settings.salesChannels");
  const { data: balance } = useQuery(aiCreditsQueries.balance());

  const mascotState = resolveAdvisorMascotState(status, balance?.enabled ? balance : null);

  return (
    <Card className={cn("@container/section min-w-0", className)}>
      <CardPanel className="space-y-4 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <AiMascot role="advisor" state={mascotState} size={48} />
          <div className="min-w-0 flex-1 space-y-1" aria-live="polite">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="font-semibold">{tPages("advisor.title")}</h3>
              {status === "live" && (
                <Badge variant="success" className="gap-1.5">
                  <span aria-hidden className="size-1.5 rounded-full bg-current" />
                  {t("status.online")}
                </Badge>
              )}
              {status === "paused" && (
                <Badge variant="tertiary">{tChannels("status.values.paused")}</Badge>
              )}
            </div>
            <p className="text-muted-foreground text-sm">
              {status === "paused"
                ? t("status.paused")
                : t.rich("status.mode", {
                    mode: t(MODE_LABEL_KEYS[mode]),
                    b: (chunks) => <span className="text-foreground font-medium">{chunks}</span>,
                  })}
            </p>
          </div>
        </div>

        {status === "pending" && (
          <p className="bg-primary/8 dark:bg-primary/16 rounded-xl px-3.5 py-3 text-sm">
            {t.rich("status.pending", {
              b: (chunks) => <span className="font-semibold">{chunks}</span>,
            })}
          </p>
        )}

        <div className="divide-border/70 divide-y *:py-4 *:first:pt-0 *:last:pb-0 *:empty:hidden">
          {toggle}
          <div>
            <AiCreditsMeter usage="advisor" />
          </div>
        </div>

        <div className="grid gap-2 sm:flex sm:flex-wrap">
          {status === "live" && (
            <Button
              variant="outline"
              size="sm"
              className="max-sm:h-11"
              render={<a href={storefrontUrl} target="_blank" rel="noreferrer" />}
            >
              <ExternalLinkIcon className="size-4" aria-hidden />
              {tChannels("channels.storefront.viewAction")}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="max-sm:h-11"
            render={<Link href="/dashboard/ai-assistant/conversations" />}
          >
            <ChatIcon className="size-4" aria-hidden />
            {tPages("conversations.title")}
          </Button>
        </div>
      </CardPanel>
    </Card>
  );
};
