"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { ArrowRightIcon, CreditCardIcon } from "@louez/ui/icons";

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
        <DialogHeader sky="green">
          <DialogIcon tone="primary">
            <CreditCardIcon />
          </DialogIcon>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="border-primary/20 bg-primary/5 rounded-lg border p-4">
            <p className="text-muted-foreground text-sm">{t("benefits")}</p>
          </div>
        </DialogPanel>
        <DialogFooter variant="stacked">
          <Button
            variant="ghost"
            size="lg"
            className="text-muted-foreground"
            onClick={() => onOpenChange(false)}
          >
            {t("keepRequest")}
          </Button>
          <Button size="xl" render={<Link href="/dashboard/settings/payments" />}>
            {t("configureStripe")}
            <ArrowRightIcon className="ml-2 h-4 w-4" />
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
