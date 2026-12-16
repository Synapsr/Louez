"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarCheck, Check, MessageSquare, Package, Users, Zap } from "lucide-react";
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
import { IconTile } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

import { ULTRA_UPGRADE_HREF } from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import { UltraMark } from "@/components/dashboard/ultra/ultra-mark";
import ultraStyles from "@/components/dashboard/ultra/ultra-look.module.css";

export type LimitType = "products" | "reservations" | "customers" | "sms";

interface UpgradeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  limitType: LimitType;
  currentCount: number;
  limit: number;
}

const LIMIT_ICONS = {
  products: Package,
  reservations: CalendarCheck,
  customers: Users,
  sms: MessageSquare,
};

// What Ultra lifts, the limit just hit first (dashboard.settings.subscription.plans.features).
const ULTRA_UNLIMITED: Record<LimitType, string[]> = {
  reservations: ["unlimitedReservations", "unlimitedProducts", "unlimitedCustomers"],
  products: ["unlimitedProducts", "unlimitedReservations", "unlimitedCustomers"],
  customers: ["unlimitedCustomers", "unlimitedReservations", "unlimitedProducts"],
  sms: ["unlimitedReservations", "unlimitedProducts", "unlimitedCustomers"],
};
const ULTRA_EXTRAS = ["whiteLabel", "customDomain", "prioritySupport"];

/**
 * A creation refused at a plan limit. Only Pro has limits, so the way out is always
 * Ultra, and the dialog wears its look, as the limit banners do (LimitBanner): Ultra's
 * night card on top with the usage against the limit, what Ultra lifts below, and the
 * white-on-black « Unlock unlimited with Ultra » straight to its confirmation on the
 * plan page (price, discount and proration said there, never guessed here).
 */
export function UpgradeModal({
  open,
  onOpenChange,
  limitType,
  currentCount,
  limit,
}: UpgradeModalProps) {
  const router = useRouter();
  const t = useTranslations("upgradeModal");
  const tPlan = useTranslations("dashboard.settings.subscription.plans");
  const [isNavigating, setIsNavigating] = useState(false);

  const isOverLimit = currentCount > limit;
  const percentUsed = limit > 0 ? Math.min(100, Math.round((currentCount / limit) * 100)) : 100;

  const handleUpgrade = () => {
    setIsNavigating(true);
    router.push(ULTRA_UPGRADE_HREF);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="overflow-hidden p-zero sm:max-w-md">
        {/* Ultra's night card, as on the plan page; `data-layout="hero"` gives the
            dialog's cross its light look over it. */}
        <div
          data-layout="hero"
          className={cn(
            "relative isolate m-s shrink-0 space-y-l overflow-hidden corner-l p-xl",
            ultraStyles.prisme,
            ultraStyles.grain,
          )}
        >
          <div className="flex items-center gap-m">
            <UltraMark />
            <span className="text-body-s text-white/65">{tPlan("ultraTagline")}</span>
          </div>
          <div className="space-y-s">
            <p className="text-display-xxs font-heavy tabular-nums">
              {currentCount}
              <span className="text-body-l font-medium text-white/55"> / {limit}</span>
            </p>
            <div className="h-1.5 w-full max-w-60 overflow-hidden corner-full bg-white/15">
              <div className="h-full corner-full bg-white" style={{ width: `${percentUsed}%` }} />
            </div>
          </div>
        </div>

        <DialogHeader>
          <DialogTitle>
            {isOverLimit ? t(`${limitType}.overLimitTitle`) : t(`${limitType}.limitReachedTitle`)}
          </DialogTitle>
          <DialogDescription>
            {isOverLimit
              ? t(`${limitType}.overLimitDescription`, { count: currentCount, limit })
              : t(`${limitType}.limitReachedDescription`, { count: currentCount, limit })}
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <ul className="space-y-s text-body-m">
            {[...ULTRA_UNLIMITED[limitType], ...ULTRA_EXTRAS].map((feature) => (
              <li key={feature} className="flex items-start gap-m">
                <Check aria-hidden className="mt-xxs size-4 shrink-0" />
                {tPlan(`features.${feature}`)}
              </li>
            ))}
          </ul>
        </DialogPanel>

        <DialogFooter>
          <Button data-dismiss variant="ghost" onClick={() => onOpenChange(false)}>
            {t("maybeLater")}
          </Button>
          <Button onClick={handleUpgrade} isPending={isNavigating} className="gap-m pe-[4px]">
            {t.rich("unlockUnlimited", {
              plan: (chunks) => (
                <UltraMark className="h-7 px-m text-body-s ring-1 ring-white/25">
                  {chunks}
                </UltraMark>
              ),
            })}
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
  className?: string;
}

export function BlurOverlay({ limitType, currentPlan = "pro", className }: BlurOverlayProps) {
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
        {/* Straight to the plan's confirmation, as the limit banner. */}
        <Button render={<Link href={ULTRA_UPGRADE_HREF} />} className="gap-m">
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
  className?: string;
}

export function LimitBanner({
  limitType,
  current,
  limit,
  currentPlan: _currentPlan = "pro",
  className,
}: LimitBannerProps) {
  const t = useTranslations("upgradeModal");
  const percentUsed = Math.min(100, Math.round((current / limit) * 100));
  const isAtLimit = current >= limit;

  if (percentUsed < 80) return null;

  // Only Pro has limits, so the way out is always Ultra. The words sit on the
  // page's own card; the right side turns, from white to night along a curved
  // edge (an ellipse anchored on the right, not a straight ramp), into Ultra's
  // card of the plan page (ultra-look.module.css), its beam behind the white
  // button.
  return (
    <div
      className={cn(
        "relative isolate flex flex-wrap items-center gap-x-xl gap-y-l overflow-hidden corner-l edge-s border-border bg-card py-l ps-xl pe-l",
        className,
      )}
    >
      <div
        aria-hidden
        className={cn(
          "absolute inset-y-0 end-0 -z-10 w-[min(70%,44rem)] isolate",
          "[mask-image:radial-gradient(ellipse_100%_190%_at_100%_50%,#000_38%,rgb(0_0_0/0.82)_50%,rgb(0_0_0/0.5)_62%,rgb(0_0_0/0.2)_74%,rgb(0_0_0/0.05)_84%,transparent_94%)]",
          ultraStyles.prisme,
          ultraStyles.grain,
        )}
      />
      <div className="min-w-0 flex-1 space-y-s">
        <p className="font-heavy">
          {isAtLimit ? t(`${limitType}.bannerAtLimit`) : t(`${limitType}.bannerNearLimit`)}
        </p>
        <div className="flex items-center gap-l">
          <div className="h-1.5 w-full max-w-60 overflow-hidden corner-full bg-muted">
            <div
              className="h-full corner-full bg-foreground transition-all"
              style={{ width: `${percentUsed}%` }}
            />
          </div>
          <span className="text-muted-foreground text-body-m whitespace-nowrap tabular-nums">
            {t("usage", { current, limit, percent: percentUsed })}
          </span>
        </div>
      </div>
      {/* Straight to Ultra's confirmation on the plan page (price, proration,
          « Confirmer »): the banner already says why.
          The plan named by its own mark, the black pill of the menu, with
          the same 8px above, below and after it (48px button, 32px pill;
          `!` because Lagon's padding outranks a plain one). */}
      <Button
        render={<Link href={ULTRA_UPGRADE_HREF} />}
        variant="outline"
        size="xl"
        className="h-12 shrink-0 gap-m border-transparent bg-white !pe-[8px] text-neutral-950 hover:bg-white/90 in-[.theme-lagon]:h-12"
      >
        {t.rich("unlockUnlimited", {
          plan: (chunks) => <UltraMark className="h-8 px-l text-body-m">{chunks}</UltraMark>,
        })}
      </Button>
    </div>
  );
}
