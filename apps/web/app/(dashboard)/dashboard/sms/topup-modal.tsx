"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations, useLocale } from "next-intl";
import Link from "next/link";
import { CreditCard, Sparkles, X, ArrowRight } from "lucide-react";

import {
  Alert,
  AlertDescription,
  Badge,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { Button } from "@louez/ui";
import {
  RadioCard,
  RadioCardAside,
  RadioCardContent,
  RadioCardGroup,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import { TriangleAlertIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { InfoCallout } from "@/components/dashboard/info-callout";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { apiErrorCode, apiErrorKey } from "@/lib/orpc/errors";
import { smsMutations } from "@/lib/queries/sms.queries";
import { ULTRA_UPGRADE_HREF } from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import {
  SMS_TOPUP_PACKAGES,
  SMS_TOPUP_PRICING,
  ULTRA_INCLUDED_SMS,
} from "@/lib/sms/sms-topup.constants";

import { BillingFillIcon } from "@louez/ui/icons/fill";

interface TopupModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  priceCents: number;
  planSlug: string;
}

export function TopupModal({ open, onOpenChange, priceCents, planSlug }: TopupModalProps) {
  const t = useTranslations("dashboard.sms.topup");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [selectedPackage, setSelectedPackage] = useState<number>(100);
  const checkout = useMutation(smsMutations.createTopupCheckout());
  const loading = checkout.isPending;
  const [showUpsell, setShowUpsell] = useState(true);

  const priceEuros = priceCents / 100;
  const showUltraSmsUpsell = planSlug === "pro" || planSlug === "pay_as_you_go";
  const planLabel =
    planSlug === "pay_as_you_go"
      ? "Pay as you go"
      : planSlug.charAt(0).toUpperCase() + planSlug.slice(1);

  const errorText = (failure: Error) => {
    if (apiErrorCode(failure) === "SMS_TOPUP_NOT_AVAILABLE") return t("errors.notEligible");
    const key = apiErrorKey(failure);
    return key && tErrors.has(key) ? tErrors(key) : t("errors.generic");
  };
  const error = checkout.error ? errorText(checkout.error) : null;

  const handlePurchase = () =>
    checkout.mutate(
      { quantity: selectedPackage, locale },
      {
        onSuccess: ({ url }) => {
          window.location.href = url;
        },
      },
    );

  const formatPrice = (cents: number) => {
    return (cents / 100).toFixed(2).replace(".", ",") + "€";
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        <DialogHeader sky="ambre" layout="hero" heroKey={<BillingFillIcon />}>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>
            {t("description", {
              price: priceEuros.toFixed(2).replace(".", ","),
              plan: planLabel,
            })}
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div className="space-y-xl pt-m">
            {showUltraSmsUpsell && showUpsell && (
              <div className="relative overflow-hidden corner-xl bg-muted p-xl">
                <button
                  type="button"
                  onClick={() => setShowUpsell(false)}
                  aria-label={tCommon("close")}
                  className={cn(
                    "absolute right-2.5 top-2.5",
                    "corner-full p-xs",
                    "text-muted-foreground transition-colors",
                    "hover:bg-well-hover hover:text-foreground",
                  )}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <div className="flex items-start gap-l pr-xxl">
                  <DashboardIconTile
                    icon={Sparkles}
                    accent="primary"
                    size="sm"
                    className="mt-xxs"
                  />
                  <div className="flex-1 space-y-m">
                    <p className="text-body-m font-medium text-primary">{t("upsell.didYouKnow")}</p>
                    <p className="text-body-s text-muted-foreground">
                      {t("upsell.ultraBenefit", {
                        price: formatPrice(SMS_TOPUP_PRICING.ultra),
                        count: ULTRA_INCLUDED_SMS,
                      })}
                    </p>
                    <Button
                      variant="outline"
                      className="h-7 text-body-s"
                      render={<Link href={ULTRA_UPGRADE_HREF} />}
                    >
                      {t("upsell.upgradeToUltra")}
                      <ArrowRight className="ml-s h-3 w-3" />
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Package selection */}
            <RadioCardGroup
              aria-label={t("title")}
              value={selectedPackage}
              onValueChange={(value) => setSelectedPackage(Number(value))}
              density="row"
              columns={2}
            >
              {SMS_TOPUP_PACKAGES.map((pkg) => {
                const totalCents = pkg * priceCents;
                const isPopular = pkg === 100;

                return (
                  <RadioCard key={pkg} value={pkg}>
                    <RadioCardContent>
                      <RadioCardTitle className="flex flex-wrap items-center gap-m">
                        <span className="tabular-nums">{pkg} SMS</span>
                        {isPopular && <Badge size="xs">{t("popular")}</Badge>}
                      </RadioCardTitle>
                    </RadioCardContent>
                    <RadioCardAside className="font-heavy">
                      {formatPrice(totalCents)}
                    </RadioCardAside>
                  </RadioCard>
                );
              })}
            </RadioCardGroup>

            {/* Info message */}
            <InfoCallout>{t("info")}</InfoCallout>

            {/* Error message */}
            {error && (
              <Alert variant="error">
                <TriangleAlertIcon />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </div>
        </DialogPanel>

        <DialogFooter>
          <Button
            data-dismiss
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            {t("cancel")}
          </Button>
          <Button onClick={handlePurchase} isPending={loading} pendingContent={t("processing")}>
            <CreditCard data-slot="icon" />
            {t("pay", {
              amount: formatPrice(selectedPackage * priceCents),
            })}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
