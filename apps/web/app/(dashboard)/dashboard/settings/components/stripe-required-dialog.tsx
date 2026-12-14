"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { ArrowRightIcon } from "@louez/ui/icons";
import { BillingFillIcon } from "@louez/ui/icons/fill";

interface StripeRequiredDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Opens when the store picks online payment before its Stripe account can charge. */
export const StripeRequiredDialog = ({ open, onOpenChange }: StripeRequiredDialogProps) => {
  const t = useTranslations("dashboard.settings.reservationSettings.stripeRequired");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        <DialogHeader sky="ambre" layout="hero" heroKey={<BillingFillIcon />}>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="bg-muted corner-l p-xl">
            <p className="text-muted-foreground text-body-m">{t("benefits")}</p>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button
            data-dismiss
            variant="ghost"
            className="text-muted-foreground"
            onClick={() => onOpenChange(false)}
          >
            {t("keepRequest")}
          </Button>
          <Button render={<Link href="/dashboard/settings/payments" />}>
            {t("configureStripe")}
            <ArrowRightIcon className="ml-m h-4 w-4" />
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
