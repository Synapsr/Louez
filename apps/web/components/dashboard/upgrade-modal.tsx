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
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@louez/ui";
import { Button } from "@louez/ui";
import { Badge } from "@louez/ui";
import { Alert, AlertDescription, AlertTitle } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import {
  CustomersFillIcon,
  GrowthFillIcon,
  MessageFillIcon,
  ProductFillIcon,
  ReservationFillIcon,
} from "@louez/ui/icons/fill";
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

// The same limits, filled, for the glass key of the hero.
const LIMIT_HERO_ICONS = {
  products: ProductFillIcon,
  reservations: ReservationFillIcon,
  customers: CustomersFillIcon,
  sms: MessageFillIcon,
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

  const HeroIcon = LIMIT_HERO_ICONS[limitType];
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
      <DialogPopup className="sm:max-w-md overflow-hidden p-zero">
        {/* Ambre, the sky of money and plans, as a hero. */}
        <DialogHeader sky="ambre" layout="hero" heroKey={isOverLimit ? <GrowthFillIcon /> : <HeroIcon />}>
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
            <Alert variant="success" role={undefined} className="mb-xxl">
              <Sparkles />
              <AlertTitle>{t(`${limitType}.successMessage`)}</AlertTitle>
              <AlertDescription>{t(`${limitType}.successSubtext`)}</AlertDescription>
            </Alert>
          )}

          {/* Upgrade CTA card */}
          <div className="corner-m edge-s bg-card p-xl">
            <div className="flex items-center gap-l mb-l">
              <Badge variant="progress" className="edge-none gap-xs">
                <StarSolidIcon className="h-3 w-3" />
                {targetPlanName}
              </Badge>
              <Badge variant="success">{t("earlyBird")}</Badge>
            </div>

            <p className="text-body-m text-muted-foreground mb-xl">
              {t(`${limitType}.upgradeDescription`, { plan: targetPlanName })}
            </p>

            {/* Key benefits */}
            <ul className="space-y-m mb-xl">
              {[
                t(`${limitType}.benefit1`, { plan: targetPlanName }),
                t(`${limitType}.benefit2`),
                t(`${limitType}.benefit3`),
              ].map((benefit, i) => (
                <li key={i} className="flex items-center gap-m text-body-m">
                  <Check className="h-4 w-4 text-primary flex-shrink-0" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
          </div>
        </DialogPanel>

        <DialogFooter>
          <Button
            data-dismiss
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="text-muted-foreground"
          >
            {t("maybeLater")}
          </Button>
          <Button onClick={handleUpgrade} disabled={isNavigating} className="gap-m">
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
      <div className="text-center px-xl py-xxl max-w-sm">
        <div className="flex justify-center mb-xl">
          <IconTile size="xl" shape="round">
            <Icon className="size-6" />
          </IconTile>
        </div>
        <h3 className="font-heavy text-body-l mb-m">{t(`${limitType}.blurTitle`)}</h3>
        <p className="text-body-m text-muted-foreground mb-xl">
          {t(`${limitType}.blurDescription`, { plan: targetPlan })}
        </p>
        <Button onClick={onUpgradeClick} className="gap-m">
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
        "corner-m edge-s p-xl",
        // Near the limit is information (stone); at the limit, a warning.
        isAtLimit ? "bg-warning/5 border-warning/30" : "bg-card border-border",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-xl">
        <div className="flex items-center gap-l">
          <div
            className={cn(
              "flex h-10 w-10 items-center justify-center corner-full flex-shrink-0",
              isAtLimit ? "bg-warning/10" : "bg-muted",
            )}
          >
            <TrendingUp className={cn("h-5 w-5", isAtLimit ? "text-warning-ink" : "text-foreground")} />
          </div>
          <div>
            <p className="font-medium">
              {isAtLimit ? t(`${limitType}.bannerAtLimit`) : t(`${limitType}.bannerNearLimit`)}
            </p>
            <p className="text-body-m text-muted-foreground">
              {t("usage", { current, limit, percent: percentUsed })}
            </p>
          </div>
        </div>
        <Button
          onClick={onUpgradeClick}
          variant={isAtLimit ? "default" : "outline"}
          className="flex-shrink-0 gap-xs"
        >
          <Zap className="h-3.5 w-3.5" />
          {t("upgrade")}
        </Button>
      </div>

      {/* Progress bar */}
      <div className="mt-l h-2 corner-full bg-muted overflow-hidden">
        <div
          className={cn(
            "h-full corner-full transition-all",
            isAtLimit ? "bg-warning" : "bg-foreground",
          )}
          style={{ width: `${percentUsed}%` }}
        />
      </div>
    </div>
  );
}
