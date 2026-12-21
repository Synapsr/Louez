"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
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
import { cn } from "@louez/utils";

import { ULTRA_UPGRADE_HREF } from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import { UltraFadeCard } from "@/components/dashboard/ultra/ultra-fade-card";
import { UltraMark } from "@/components/dashboard/ultra/ultra-mark";
import ultraStyles from "@/components/dashboard/ultra/ultra-look.module.css";
import { PlanManagedOutsideNotice } from "@/components/native/plan-managed-outside-notice";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";

export type LimitType = "products" | "reservations" | "customers" | "sms";

interface UpgradeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  limitType: LimitType;
  currentCount: number;
  limit: number;
}

// What Ultra lifts, the limit just hit first (dashboard.settings.subscription.plans.features).
const ULTRA_UNLIMITED: Record<LimitType, string[]> = {
  reservations: ["unlimitedReservations", "unlimitedCollaborators"],
  products: ["unlimitedProducts", "unlimitedReservations", "unlimitedCollaborators"],
  customers: ["unlimitedCustomers", "unlimitedReservations", "unlimitedCollaborators"],
  sms: ["unlimitedReservations", "unlimitedCollaborators"],
};
const ULTRA_EXTRAS = ["aiPhone", "whiteLabel", "prioritySupport"];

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
  const tCommon = useTranslations("common");
  const [isNavigating, setIsNavigating] = useState(false);
  // Inside the Louez app the limit is said, and nothing is sold (lib/native/purchases.ts).
  const purchasesAllowed = usePurchasesAllowed();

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
          {purchasesAllowed ? (
            <div className="flex items-center gap-m">
              <UltraMark />
              <span className="text-body-s text-white/65">{tPlan("ultraTagline")}</span>
            </div>
          ) : null}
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
          {purchasesAllowed ? (
            <ul className="space-y-s text-body-m">
              {[...ULTRA_UNLIMITED[limitType], ...ULTRA_EXTRAS].map((feature) => (
                <li key={feature} className="flex items-start gap-m">
                  <Check aria-hidden className="mt-xxs size-4 shrink-0" />
                  {tPlan(`features.${feature}`)}
                </li>
              ))}
            </ul>
          ) : (
            <PlanManagedOutsideNotice />
          )}
        </DialogPanel>

        <DialogFooter>
          {purchasesAllowed ? null : (
            <Button data-dismiss variant="outline" onClick={() => onOpenChange(false)}>
              {tCommon("close")}
            </Button>
          )}
          {purchasesAllowed ? (
            <>
              <Button data-dismiss variant="ghost" onClick={() => onOpenChange(false)}>
                {t("maybeLater")}
              </Button>
              <Button onClick={handleUpgrade} isPending={isNavigating} className="gap-m !pe-[4px]">
                {t.rich("unlockUnlimited", {
                  plan: (chunks) => (
                    <UltraMark className="h-7 px-m text-body-s ring-1 ring-white/25">
                      {chunks}
                    </UltraMark>
                  ),
                })}
              </Button>
            </>
          ) : null}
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
  className?: string;
}

/**
 * Over the rows past the limit: Ultra's night card, small, centred on the blurred rows,
 * what is hidden and the way to see it, the white button straight to Ultra's
 * confirmation, as the limit banner and dialog.
 */
export function BlurOverlay({ limitType, className }: BlurOverlayProps) {
  const t = useTranslations("upgradeModal");
  const purchasesAllowed = usePurchasesAllowed();

  return (
    <div
      className={cn(
        "absolute inset-0 z-10 flex items-center justify-center p-xl",
        "bg-gradient-to-t from-background via-background/90 to-background/60",
        className,
      )}
    >
      <div
        className={cn(
          "relative isolate w-full max-w-sm space-y-l overflow-hidden corner-l p-xl text-center",
          ultraStyles.prisme,
          ultraStyles.grain,
        )}
      >
        {purchasesAllowed ? <UltraMark /> : null}
        <div className="space-y-xs">
          <h3 className="text-body-l font-heavy">{t(`${limitType}.blurTitle`)}</h3>
          {purchasesAllowed ? (
            <p className="text-body-m text-white/65">
              {t(`${limitType}.blurDescription`, { plan: "Ultra" })}
            </p>
          ) : (
            <PlanManagedOutsideNotice className="text-white/65" />
          )}
        </div>
        {purchasesAllowed ? (
          <Button
            render={<Link href={ULTRA_UPGRADE_HREF} />}
            variant="outline"
            className="gap-s border-transparent bg-white !pe-[4px] text-neutral-950 hover:bg-white/90"
          >
            {t.rich("unlockUnlimited", {
              plan: (chunks) => <UltraMark className="h-7 px-m text-body-s">{chunks}</UltraMark>,
            })}
          </Button>
        ) : null}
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
  className?: string;
}

export function LimitBanner({ limitType, current, limit, className }: LimitBannerProps) {
  const t = useTranslations("upgradeModal");
  const purchasesAllowed = usePurchasesAllowed();
  const percentUsed = Math.min(100, Math.round((current / limit) * 100));
  const isAtLimit = current >= limit;

  if (percentUsed < 80) return null;

  // Only Pro has limits, so the way out is always Ultra: the card fades into
  // Ultra's night behind the white button (UltraFadeCard).
  return (
    <UltraFadeCard
      className={className}
      action={
        // Inside the Louez app the banner only says the usage (lib/native/purchases.ts).
        !purchasesAllowed ? null : (
          // Straight to Ultra's confirmation on the plan page (price, proration,
          // « Confirmer »): the banner already says why. The same button as the
          // limit dialog's and the hidden rows': the plan's mark with 4px above,
          // below and after it (`!` because Lagon's padding outranks a plain one).
          <Button
            render={<Link href={ULTRA_UPGRADE_HREF} />}
            variant="outline"
            className="shrink-0 gap-s border-transparent bg-white !pe-[4px] text-neutral-950 hover:bg-white/90"
          >
            {t.rich("unlockUnlimited", {
              plan: (chunks) => <UltraMark className="h-7 px-m text-body-s">{chunks}</UltraMark>,
            })}
          </Button>
        )
      }
    >
      <div className="space-y-s">
        <p className="font-heavy">
          {isAtLimit ? t(`${limitType}.bannerAtLimit`) : t(`${limitType}.bannerNearLimit`)}
        </p>
        <div className="flex items-center gap-l">
          <div className="h-1.5 w-full max-w-60 overflow-hidden corner-full bg-white/15">
            <div
              className="h-full corner-full bg-white transition-all"
              style={{ width: `${percentUsed}%` }}
            />
          </div>
          <span className="text-body-m whitespace-nowrap text-white/55 tabular-nums">
            {t("usage", { current, limit, percent: percentUsed })}
          </span>
        </div>
      </div>
    </UltraFadeCard>
  );
}
