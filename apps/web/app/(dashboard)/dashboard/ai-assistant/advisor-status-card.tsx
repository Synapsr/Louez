"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button, Card, CardPanel } from "@louez/ui";
import { ChatIcon, ExternalLinkIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import {
  openAiCreditsTopup,
  useAiCreditsTopupAvailable,
} from "@/components/dashboard/ai-credits-topup-host";
import { aiCreditsLevel } from "@/components/dashboard/ai-credits/util.ai-credits";
import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import { resolveAdvisorMascotState, type AdvisorStatus } from "./advisor-form-state";

const CREDITS_PAGE = "/dashboard/ai-credits";

interface AdvisorStatusCardProps {
  status: AdvisorStatus;
  storefrontUrl: string;
  /** The "enable" switch: a form field, so the form renders it. */
  toggle: ReactNode;
  className?: string;
}

/**
 * Whether the advisor is on the storefront right now: the mascot carries the
 * state (and the credit level), one line names it with the two ways to go and
 * see it, the switch pauses it. Under a hairline, the AI credits it runs on.
 */
export const AdvisorStatusCard = ({
  status,
  storefrontUrl,
  toggle,
  className,
}: AdvisorStatusCardProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor");
  const tCredits = useTranslations("dashboard.aiCredits");
  const tNav = useTranslations("dashboard.navigation");
  const tPages = useTranslations("dashboard.aiAssistant.pages");
  const tChannels = useTranslations("dashboard.settings.salesChannels");
  const { data: balance } = useQuery(aiCreditsQueries.balance());
  const canOpenTopup = useAiCreditsTopupAvailable();

  const mascotState = resolveAdvisorMascotState(status, balance?.enabled ? balance : null);
  const level = balance?.enabled ? aiCreditsLevel(balance.totalCredits) : null;
  const creditsAlert = level === "low" || level === "empty";

  const links = (
    <>
      <Button
        variant="secondary"
        size="sm"
        className="max-sm:h-10 max-sm:px-l"
        render={<a href={storefrontUrl} target="_blank" rel="noreferrer" />}
      >
        <ExternalLinkIcon className="size-4" aria-hidden />
        {tChannels("channels.storefront.viewAction")}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        className="max-sm:h-10 max-sm:px-l"
        render={<Link href="/dashboard/ai-assistant/conversations" />}
      >
        <ChatIcon className="size-4" aria-hidden />
        {tPages("conversations.title")}
      </Button>
    </>
  );

  return (
    // Its layout follows its own width, not the screen's: beside the form
    // column (and with the assistant panel open) the card is phone-narrow on
    // a wide screen, and the buttons beside the mascot ran under the switch.
    <Card className={cn("@container/status min-w-0", className)}>
      <CardPanel className="divide-border/70 divide-y p-zero">
        <div className="space-y-l p-xl sm:p-xxl">
          <div className="flex items-center gap-l">
            <AiMascot role="advisor" state={mascotState} size={44} />
            <div className="min-w-0 flex-1 space-y-m" aria-live="polite">
              {status === "pending" ? (
                <p className="text-body-m">
                  {t.rich("status.pending", {
                    b: (chunks) => <span className="block font-heavy">{chunks}</span>,
                  })}
                </p>
              ) : (
                <div className="space-y-xxs">
                  <p className="flex items-center gap-m font-heavy">
                    <span
                      aria-hidden
                      className={cn(
                        "size-2 shrink-0 corner-full",
                        status === "live" ? "bg-success" : "bg-muted-foreground/50",
                      )}
                    />
                    {status === "live" ? t("status.online") : tChannels("status.values.paused")}
                  </p>
                  {status === "paused" && (
                    <p className="text-muted-foreground text-body-m">{t("status.paused")}</p>
                  )}
                </div>
              )}
              {/* Beside the mascot when the card has room, right under the state line. */}
              {status === "live" && (
                <div className="hidden flex-wrap gap-m @sm/status:flex">{links}</div>
              )}
            </div>
            {toggle}
          </div>
          {/* A narrow card (a phone, or a column): the two buttons share its
              width under the state, and stack when a label would not fit its
              half (never cut). */}
          {status === "live" && (
            <div className="flex flex-wrap gap-m @sm/status:hidden [&>*]:min-w-fit [&>*]:flex-1">
              {links}
            </div>
          )}
        </div>

        {level && (
          <div
            role={creditsAlert ? "status" : undefined}
            className={cn(
              "flex flex-wrap items-center gap-x-l gap-y-m",
              "px-xl py-xl",
              "sm:px-xxl",
            )}
          >
            <div className="min-w-0 flex-1">
              <p className="text-body-m font-medium">{tNav("aiCredits")}</p>
              <p className="text-muted-foreground text-body-m">
                {balance?.totalCredits == null
                  ? tCredits("unlimited")
                  : tCredits.rich("page.balanceValue", {
                      count: Math.round(balance.totalCredits * 10) / 10,
                      value: (chunks) => (
                        <span className="text-foreground font-heavy tabular-nums">{chunks}</span>
                      ),
                    })}
              </p>
            </div>
            {level === "low" && <Badge variant="warning">{tCredits("lowBalance")}</Badge>}
            {level === "empty" && <Badge variant="failed">{tCredits("emptyBalance")}</Badge>}
            {creditsAlert ? (
              canOpenTopup ? (
                <Button type="button" size="sm" onClick={openAiCreditsTopup}>
                  {tCredits("recharge")}
                </Button>
              ) : (
                <Button size="sm" render={<Link href={`${CREDITS_PAGE}?recharge=1`} />}>
                  {tCredits("recharge")}
                </Button>
              )
            ) : (
              <Link
                href={CREDITS_PAGE}
                className="text-primary-ink hover:text-primary focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-xs corner-s text-body-m font-medium outline-none focus-visible:ring-[3px] sm:min-h-0"
              >
                {tCredits("manage")}
                <ArrowRight aria-hidden className="size-3.5" />
              </Link>
            )}
          </div>
        )}
      </CardPanel>
    </Card>
  );
};
