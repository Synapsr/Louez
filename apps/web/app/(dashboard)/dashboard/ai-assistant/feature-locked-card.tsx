"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Button, Card, CardPanel } from "@louez/ui";

import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import {
  PRO_UPGRADE_HREF,
  ULTRA_UPGRADE_HREF,
} from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";
import { PlanManagedOutsideNotice } from "@/components/native/plan-managed-outside-notice";

interface FeatureLockedCardProps {
  variant: "advisor" | "voice" | "assistant";
  /**
   * `stacked`: for a narrow column (the copilot's side panel), the same
   * content centred and one under the other, the button full width, without
   * the card: the panel already is the surface.
   */
  layout?: "row" | "stacked";
  /** Called as the upgrade link is followed: the copilot closes, the plan page gets the room. */
  onUpgrade?: () => void;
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
export const FeatureLockedCard = ({
  variant,
  layout = "row",
  onUpgrade,
}: FeatureLockedCardProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.locked");
  const tHero = useTranslations("dashboard.aiAssistant.hero");
  const tChat = useTranslations("dashboard.aiChat.limits");
  const purchasesAllowed = usePurchasesAllowed();

  const title = t("featureLocked");
  // Inside the app the assistant's reason names no plan to unlock it with.
  const body =
    variant === "assistant"
      ? tChat(purchasesAllowed ? "upgradeRequired" : "upgradeRequiredInApp")
      : tHero(`${variant}.b1`);
  // Voice receptionist is Ultra-only; advisor and dashboard assistant unlock on Pro.
  const upgradeHref = variant === "voice" ? ULTRA_UPGRADE_HREF : PRO_UPGRADE_HREF;
  const upgradeLabel =
    variant === "assistant"
      ? tChat("upgrade")
      : variant === "voice"
        ? t("upgradeUltra")
        : t("upgrade");
  // Inside the Louez app the plan is not sold: a neutral line in the button's place.
  const upgrade = (className: string) =>
    purchasesAllowed ? (
      <Button render={<Link href={upgradeHref} onClick={onUpgrade} />} className={className}>
        {upgradeLabel}
      </Button>
    ) : (
      <PlanManagedOutsideNotice className={className} />
    );

  if (layout === "stacked") {
    return (
      <div className="flex flex-col items-center gap-xl text-center">
        {variant === "assistant" && <AiMascot state="sleep" size={48} />}
        <div className="space-y-xs">
          <h3 className="text-body-l font-heavy text-balance">{title}</h3>
          <p className="text-muted-foreground text-body-m text-balance">{body}</p>
        </div>
        {upgrade("w-full")}
      </div>
    );
  }

  return (
    <Card>
      <CardPanel className="flex flex-col items-start justify-between gap-xl p-xl sm:flex-row sm:items-center sm:p-xxl">
        <div className="flex min-w-0 items-start gap-l">
          {variant === "assistant" && <AiMascot state="sleep" size={40} className="shrink-0" />}
          <div className="min-w-0">
            <h3 className="font-heavy">{title}</h3>
            <p className="text-muted-foreground mt-xs text-body-m text-pretty">{body}</p>
          </div>
        </div>
        {upgrade("w-full shrink-0 sm:w-auto")}
      </CardPanel>
    </Card>
  );
};
