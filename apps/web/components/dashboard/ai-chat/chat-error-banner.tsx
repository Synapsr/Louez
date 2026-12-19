"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Alert, AlertAction, AlertDescription, Button } from "@louez/ui";

import {
  PRO_UPGRADE_HREF,
  ULTRA_UPGRADE_HREF,
} from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { useInstanceConfig } from "@/components/instance-provider";

import type { ChatLimitKind } from "./use-dashboard-chat";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";

interface ChatErrorBannerProps {
  message: string;
  /** Rate-limit / plan-gate errors get the softer tone; null for a real failure. */
  limitKind: ChatLimitKind | null;
  /** A plan above this one exists (`chatAccessOf`): the button then leads straight to it. */
  canUpgrade: boolean;
  /** Called when the upgrade link is followed (e.g. to close the modal). */
  onUpgradeNavigate?: () => void;
  className?: string;
}

/**
 * The chat's error strip, shared by the modal and the full-page chat so both
 * surfaces answer a failed request with exactly the same voice: an error
 * alert for real failures, a neutral one when the merchant hit a limit.
 * Every limit offers the way to the plans, as in prod: straight to the plan
 * that lifts it when one exists, else to the subscription page. The mascot
 * carries the mood (`oops`, `tired`), with no word of its own.
 */
export const ChatErrorBanner = ({
  message,
  limitKind,
  canUpgrade,
  onUpgradeNavigate,
  className,
}: ChatErrorBannerProps) => {
  const t = useTranslations("dashboard.aiChat");
  // No plan to upgrade to on an instance that does not bill its stores.
  const { billingEnabled } = useInstanceConfig();
  const isLimit = limitKind !== null;
  // Never a plan to buy inside the Louez app (lib/native/purchases.ts).
  const purchasesAllowed = usePurchasesAllowed();
  const offersUpgrade = isLimit && billingEnabled && purchasesAllowed;
  // No chat on the plan: Pro opens it. A cap with a plan above: Ultra. Otherwise
  // (the minute's pace, or already on the top plan): the subscription page.
  const upgradeHref =
    limitKind === "upgrade"
      ? PRO_UPGRADE_HREF
      : canUpgrade && limitKind !== "minute"
        ? ULTRA_UPGRADE_HREF
        : "/dashboard/settings/subscription";

  return (
    <Alert variant={isLimit ? "default" : "error"} className={className}>
      {/* The mascot is not an svg glyph, so it rides in the description row. */}
      <AlertDescription className="flex-row items-center">
        <AiMascot state={isLimit ? "tired" : "oops"} size={24} />
        <span className="flex-1 text-pretty">{message}</span>
      </AlertDescription>
      {offersUpgrade && (
        <AlertAction>
          <Button size="xs" render={<Link href={upgradeHref} onClick={onUpgradeNavigate} />}>
            {t("limits.upgrade")}
            <ArrowRight data-slot="icon" />
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
};
