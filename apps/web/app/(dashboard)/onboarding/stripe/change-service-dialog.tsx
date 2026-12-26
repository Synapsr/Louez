"use client";

import { useTranslations } from "next-intl";

import {
  Badge,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { List, ListItem, ListItemContent } from "@louez/ui/components/list";
import { CheckIcon } from "@louez/ui/icons";

import { useMeansLabel } from "@/app/(dashboard)/dashboard/settings/payments/use-means-label";
import type { PaymentService } from "@/app/(dashboard)/dashboard/settings/payments/util.payment-processors";

import { useOnboardingPreview } from "../_lib/preview-context";

interface ChangeServiceDialogProps {
  services: PaymentService[];
  service: PaymentService;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (key: PaymentService["key"]) => void;
}

/** The services that work where the store is, for an owner who already has an account at one. */
export const ChangeServiceDialog = ({
  services,
  service,
  open,
  onOpenChange,
  onChoose,
}: ChangeServiceDialogProps) => {
  const t = useTranslations("onboarding.stripe");
  const { preview } = useOnboardingPreview();
  const meansOf = useMeansLabel(preview.currency);
  const [recommended] = services;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("service.dialogTitle")}</DialogTitle>
          <DialogDescription>
            {t("service.dialogDescription", { name: recommended?.name ?? service.name })}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <List variant="spaced" render={<div />} className="-mx-m">
            {services.map(({ key, name, logo, processor }) => (
              <ListItem
                key={key}
                density="compact"
                interactive
                aria-pressed={key === service.key}
                render={<button type="button" />}
                className="w-full text-start"
                onClick={() => {
                  onChoose(key);
                  onOpenChange(false);
                }}
              >
                <span className="bg-background size-9 shrink-0 overflow-hidden corner-m edge-s">
                  <img src={logo} alt="" className="size-full object-cover" />
                </span>
                <ListItemContent>
                  <span className="flex items-center gap-m text-body-m font-heavy">
                    {name}
                    {key === recommended?.key && (
                      <Badge variant="secondary">{t("recommended")}</Badge>
                    )}
                  </span>
                  <span className="text-muted-foreground block text-body-s">
                    {meansOf(processor?.key ?? "stripe")}
                  </span>
                </ListItemContent>
                {key === service.key && <CheckIcon aria-hidden className="size-4 shrink-0" />}
              </ListItem>
            ))}
          </List>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
};
