"use client";

import { useState } from "react";

import { Check, Coins } from "lucide-react";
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
import { AiFillIcon } from "@louez/ui/icons/fill";

import { WhatsNewLinkCard } from "@/components/dashboard/whats-new-link-card";

import type { ProductImageEnhancePromoReason } from "../hooks/use-product-image-enhance";
import { AI_CREDITS_RECHARGE_HREF } from "./product-image-credits-hint";
import { PurchaseEntry } from "@/components/native/purchase-entry";

interface ProductImageEnhancePromoDialogProps {
  open: boolean;
  onClose: () => void;
  reason: ProductImageEnhancePromoReason;
  creditsPerImage: number;
}

const BENEFIT_KEYS = [
  "aiEnhancePromoBenefitBackground",
  "aiEnhancePromoBenefitFraming",
  "aiEnhancePromoBenefitConsistency",
] as const;

/** Value-first teaser for either activating AI enhancement or adding credits. */
export function ProductImageEnhancePromoDialog({
  open,
  onClose,
  reason,
  creditsPerImage,
}: ProductImageEnhancePromoDialogProps) {
  const t = useTranslations("dashboard.products.form");
  const creditsRequired = reason === "credits-required";
  const [isDemoViewerOpen, setIsDemoViewerOpen] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isDemoViewerOpen) return;
        if (!nextOpen) onClose();
      }}
    >
      <DialogPopup className="max-w-md">
        <DialogHeader sky="nuit" layout="hero" heroKey={<AiFillIcon />}>
          <DialogTitle>{t("aiEnhancePromoTitle")}</DialogTitle>
          <DialogDescription>{t("aiEnhancePromoDescription")}</DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <ul className="space-y-l">
            {BENEFIT_KEYS.map((key) => (
              <li key={key} className="flex items-start gap-l text-body-m">
                <span className="bg-muted text-foreground mt-xxs flex size-5 shrink-0 items-center justify-center corner-full">
                  <Check className="size-3" />
                </span>
                {t(key)}
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground mt-xl text-body-s">
            {creditsRequired
              ? t("aiCreditsLearnMoreCost", { count: creditsPerImage })
              : t("aiEnhancePromoNote")}
          </p>
          <WhatsNewLinkCard
            announcementId="product-image-ai"
            className="mt-xl"
            onMediaViewerOpenChange={setIsDemoViewerOpen}
          />
        </DialogPanel>

        <DialogFooter>
          <Button
            data-dismiss
            type="button"
            variant="ghost"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            {t("aiEnhancePromoClose")}
          </Button>
          <PurchaseEntry>
            <Button
              render={<Link href={AI_CREDITS_RECHARGE_HREF} target="_blank" rel="noreferrer" />}
              onClick={onClose}
            >
              <Coins data-slot="icon" />
              {t("aiCreditsRecharge")}
            </Button>
          </PurchaseEntry>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
