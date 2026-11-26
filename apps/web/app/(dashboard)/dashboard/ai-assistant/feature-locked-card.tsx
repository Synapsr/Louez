"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";
import { ArrowRight, Lock, Zap } from "lucide-react";

import { Button, Card, CardPanel } from "@louez/ui";

import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";

interface FeatureLockedCardProps {
  variant: "advisor" | "voice" | "assistant";
  /**
   * `stacked`: for a narrow column (the copilot's side panel), the same
   * content centred and one under the other, the button full width, without
   * the card: the panel already is the surface.
   */
  layout?: "row" | "stacked";
}

/**
 * What a merchant sees instead of the configuration form when the plan does not
 * include the feature: why it is closed, what it would do for the shop, and the
 * one way out. A single card — the page title already names the feature, so a
 * blurred preview of the form underneath would only repeat it.
 *
 * The lock copy lives under the advisor namespace and is shared by every face,
 * which is what the voice agent already did. The dashboard assistant says why
 * with the chat's own refusal (`aiChat.limits.upgradeRequired`), and its
 * mascot sleeps where the lock stands: it is off for this store.
 */
export const FeatureLockedCard = ({ variant, layout = "row" }: FeatureLockedCardProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.locked");
  const tHero = useTranslations("dashboard.aiAssistant.hero");
  const tChat = useTranslations("dashboard.aiChat.limits");

  const title = t("featureLocked");
  const body = variant === "assistant" ? tChat("upgradeRequired") : tHero(`${variant}.b1`);
  const upgrade = (
    <>
      <Zap className="h-4 w-4" />
      {variant === "assistant" ? tChat("upgrade") : t("upgrade")}
      <ArrowRight className="h-4 w-4" />
    </>
  );

  if (layout === "stacked") {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        {variant === "assistant" ? (
          <AiMascot state="sleep" size={48} />
        ) : (
          <DashboardIconTile icon={Lock} accent="neutral" />
        )}
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-balance">{title}</h3>
          <p className="text-muted-foreground text-sm text-balance">{body}</p>
        </div>
        <Button render={<Link href="/dashboard/subscription" />} className="w-full gap-2">
          {upgrade}
        </Button>
      </div>
    );
  }

  return (
    <Card>
      <CardPanel className="flex flex-col items-start justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          {variant === "assistant" ? (
            <AiMascot state="sleep" size={40} className="shrink-0" />
          ) : (
            <DashboardIconTile icon={Lock} accent="neutral" />
          )}
          <div className="min-w-0">
            <h3 className="font-semibold">{title}</h3>
            <p className="text-muted-foreground mt-1 text-sm text-pretty">{body}</p>
          </div>
        </div>
        <Button
          render={<Link href="/dashboard/subscription" />}
          className="w-full shrink-0 gap-2 sm:w-auto"
        >
          {upgrade}
        </Button>
      </CardPanel>
    </Card>
  );
};
