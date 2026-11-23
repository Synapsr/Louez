"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { useInstanceConfig } from "@/components/instance-provider";

import type { ChatLimitKind } from "./use-dashboard-chat";

interface ChatErrorBannerProps {
  message: string;
  /** Rate-limit / plan-gate errors get the softer tone; null for a real failure. */
  limitKind: ChatLimitKind | null;
  /** A plan above this one exists (`chatAccessOf`): only then is one offered. */
  canUpgrade: boolean;
  /** Called when the upgrade link is followed (e.g. to close the modal). */
  onUpgradeNavigate?: () => void;
  className?: string;
}

/**
 * The chat's error strip, shared by the modal and the full-page chat so both
 * surfaces answer a failed request with exactly the same voice: destructive
 * red for real failures, a neutral muted strip when the merchant hit a limit.
 * The upgrade button only answers a plan's limit, and only when a plan above
 * exists: sending too fast is not a reason to buy one. The mascot carries the
 * mood (`oops`, `tired`), with no word of its own.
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
  const offersUpgrade = isLimit && limitKind !== "minute" && canUpgrade && billingEnabled;

  return (
    <div
      role="alert"
      className={cn(
        "flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs",
        isLimit
          ? "bg-muted/50 text-foreground"
          : "border-destructive/20 bg-destructive/5 text-destructive",
        className,
      )}
    >
      <AiMascot state={isLimit ? "tired" : "oops"} size={24} />
      <span className="flex-1 text-pretty">{message}</span>
      {offersUpgrade && (
        <Button
          size="xs"
          className="shrink-0"
          render={<Link href="/dashboard/settings/subscription" onClick={onUpgradeNavigate} />}
        >
          {t("limits.upgrade")}
          <ArrowRight data-slot="icon" />
        </Button>
      )}
    </div>
  );
};
