"use client";

import { StarSolidIcon } from "@louez/ui/icons";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Sparkles,
  TrendingUp,
  Package,
  CalendarCheck,
  Users,
  ArrowRight,
  Check,
  Zap,
  MessageSquare,
} from "lucide-react";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogPanel,
  DialogIcon,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@louez/ui";
import { Button } from "@louez/ui";
import { Badge } from "@louez/ui";
import { cn } from "@louez/utils";

export type LimitType = "products" | "reservations" | "customers" | "sms";

interface UpgradeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  limitType: LimitType;
  currentCount: number;
  limit: number;
  currentPlan?: string;
  suggestedPlan?: string;
}

const LIMIT_ICONS = {
  products: Package,
  reservations: CalendarCheck,
  customers: Users,
  sms: MessageSquare,
};

export function UpgradeModal({
  open,
  onOpenChange,
  limitType,
  currentCount,
  limit,
  currentPlan = "pro",
  suggestedPlan: _suggestedPlan = "ultra",
}: UpgradeModalProps) {
  const router = useRouter();
  const t = useTranslations("upgradeModal");
  const [isNavigating, setIsNavigating] = useState(false);

  const Icon = LIMIT_ICONS[limitType];
  const isOverLimit = currentCount > limit;

  const handleUpgrade = () => {
    setIsNavigating(true);
    router.push("/dashboard/settings/subscription");
  };

  // Limits only bite on Pro (Ultra and pay-as-you-go are unlimited), so a store
  // hitting a limit is upgraded toward Ultra.
  const targetPlan = currentPlan === "pro" ? "ultra" : "pro";
  const targetPlanName = targetPlan === "pro" ? "Pro" : "Ultra";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md overflow-hidden p-0">
        {/* The site's green sky (money, plans), fading into the body. */}
        <DialogHeader sky="green">
          <DialogIcon tone="primary">{isOverLimit ? <TrendingUp /> : <Icon />}</DialogIcon>
          <DialogTitle>
            {isOverLimit
              ? t(`${limitType}.overLimitTitle`)
              : t(`${limitType}.limitReachedTitle`)}
          </DialogTitle>
          <DialogDescription>
            {isOverLimit
              ? t(`${limitType}.overLimitDescription`, {
                  count: currentCount,
                  limit,
                })
              : t(`${limitType}.limitReachedDescription`, {
                  count: currentCount,
                  limit,
                })}
          </DialogDescription>
        </DialogHeader>

        {/* Content: the panel scrolls when the plan card outgrows a short screen. */}
        <DialogPanel>
          {/* Success message */}
          {isOverLimit && (
            <div className="mb-6 rounded-lg bg-success/5 border border-success/30 p-4">
              <div className="flex gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-success/10 flex-shrink-0">
                  <Sparkles className="h-4 w-4 text-success" />
                </div>
                <div>
                  <p className="font-medium text-success-ink">
                    {t(`${limitType}.successMessage`)}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {t(`${limitType}.successSubtext`)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Upgrade CTA card */}
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-3 mb-3">
              <Badge variant="progress" className="border-0 gap-1">
                <StarSolidIcon className="h-3 w-3" />
                {targetPlanName}
              </Badge>
              <Badge variant="success">{t("earlyBird")}</Badge>
            </div>

            <p className="text-sm text-muted-foreground mb-4">
              {t(`${limitType}.upgradeDescription`, { plan: targetPlanName })}
            </p>

            {/* Key benefits */}
            <ul className="space-y-2 mb-4">
              {[
                t(`${limitType}.benefit1`, { plan: targetPlanName }),
                t(`${limitType}.benefit2`),
                t(`${limitType}.benefit3`),
              ].map((benefit, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <Check className="h-4 w-4 text-primary flex-shrink-0" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
          </div>
        </DialogPanel>

        <DialogFooter variant="stacked">
          <Button
            variant="ghost"
            size="lg"
            onClick={() => onOpenChange(false)}
            className="text-muted-foreground"
          >
            {t("maybeLater")}
          </Button>
          <Button onClick={handleUpgrade} disabled={isNavigating} className="gap-2" size="xl">
            {isNavigating ? (
              t("loading")
            ) : (
              <>
                <Zap className="h-4 w-4" />
                {t("upgradeNow")}
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

// ============================================================================
// Blur Overlay Component (for items over limit)
// ============================================================================

interface BlurOverlayProps {
  limitType: LimitType;
  currentPlan?: string;
  onUpgradeClick: () => void;
  className?: string;
}

export function BlurOverlay({
  limitType,
  currentPlan = "pro",
  onUpgradeClick,
  className,
}: BlurOverlayProps) {
  const t = useTranslations("upgradeModal");
  const Icon = LIMIT_ICONS[limitType];
  const targetPlan = currentPlan === "pro" ? "Ultra" : "Pro";

  return (
    <div
      className={cn(
        "absolute inset-0 z-10 flex items-center justify-center",
        "bg-gradient-to-t from-background via-background/95 to-background/80",
        "backdrop-blur-[2px]",
        className,
      )}
    >
      <div className="text-center px-4 py-6 max-w-sm">
        <div className="flex justify-center mb-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Icon className="h-6 w-6 text-foreground" />
          </div>
        </div>
        <h3 className="font-semibold text-lg mb-2">{t(`${limitType}.blurTitle`)}</h3>
        <p className="text-sm text-muted-foreground mb-4">
          {t(`${limitType}.blurDescription`, { plan: targetPlan })}
        </p>
        <Button onClick={onUpgradeClick} className="gap-2">
          <Zap className="h-4 w-4" />
          {t("unlock", { plan: targetPlan })}
        </Button>
      </div>
    </div>
  );
}

// ============================================================================
// Limit Banner Component (for top of pages)
// ============================================================================

interface LimitBannerProps {
  limitType: LimitType;
  current: number;
  limit: number;
  currentPlan?: string;
  onUpgradeClick: () => void;
  className?: string;
}

export function LimitBanner({
  limitType,
  current,
  limit,
  currentPlan: _currentPlan = "pro",
  onUpgradeClick,
  className,
}: LimitBannerProps) {
  const t = useTranslations("upgradeModal");
  const percentUsed = Math.min(100, Math.round((current / limit) * 100));
  const isAtLimit = current >= limit;

  if (percentUsed < 80) return null;

  return (
    <div
      className={cn(
        "rounded-lg border p-4",
        // Near the limit is information (stone); at the limit, a warning.
        isAtLimit ? "bg-warning/5 border-warning/30" : "bg-card border-border",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-full flex-shrink-0",
              isAtLimit ? "bg-warning/10" : "bg-muted",
            )}
          >
            <TrendingUp className={cn("h-5 w-5", isAtLimit ? "text-warning-ink" : "text-foreground")} />
          </div>
          <div>
            <p className="font-medium">
              {isAtLimit ? t(`${limitType}.bannerAtLimit`) : t(`${limitType}.bannerNearLimit`)}
            </p>
            <p className="text-sm text-muted-foreground">
              {t("usage", { current, limit, percent: percentUsed })}
            </p>
          </div>
        </div>
        <Button
          onClick={onUpgradeClick}
          variant={isAtLimit ? "default" : "outline"}
          className="flex-shrink-0 gap-1"
        >
          <Zap className="h-3.5 w-3.5" />
          {t("upgrade")}
        </Button>
      </div>

      {/* Progress bar */}
      <div className="mt-3 h-2 rounded-full bg-muted overflow-hidden">
        <div
          className={cn(
            "h-full rounded-full transition-all",
            isAtLimit ? "bg-warning" : "bg-foreground",
          )}
          style={{ width: `${percentUsed}%` }}
        />
      </div>
    </div>
  );
}
