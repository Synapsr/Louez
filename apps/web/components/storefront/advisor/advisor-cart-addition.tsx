"use client";

import Image from "next/image";

import { CheckIcon, ImageIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { useAdvisor } from "@/contexts/advisor-context";
import { useCartDrawer, useCartState } from "@/contexts/cart-context";
import { useStoreTimezone } from "@/contexts/store-context";
import { canOptimizeImage } from "@/lib/storage/image-optimizer";
import { formatRentalPeriod } from "@/lib/utils/store-date";

import type { AdvisorCartAddition as AdvisorCartAdditionData } from "./util.advisor-message-parts";

interface AdvisorCartAdditionProps {
  addition: AdvisorCartAdditionData;
}

/**
 * The line an `add_to_cart` call put in the cart, read from the tool output
 * already in the thread, with a shortcut to the existing cart panel.
 */
export const AdvisorCartAddition = ({ addition }: AdvisorCartAdditionProps) => {
  const t = useTranslations("storefront");
  const locale = useLocale();
  const timezone = useStoreTimezone();
  const { items } = useCartState();
  const cartDrawer = useCartDrawer();
  const { close } = useAdvisor();

  const image = items.find((item) => item.productId === addition.productId)?.productImage ?? null;

  const openCart = () => {
    close();
    cartDrawer.open();
  };

  return (
    <div className="my-2 flex flex-col gap-2.5 rounded-xl bg-success/8 p-2.5">
      <div className="flex items-center gap-3">
        <div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-muted">
          {image ? (
            <Image
              src={image}
              unoptimized={!canOptimizeImage(image)}
              alt=""
              fill
              sizes="48px"
              className="object-cover"
            />
          ) : (
            <div className="flex size-full items-center justify-center">
              <ImageIcon aria-hidden className="size-5 text-muted-foreground" />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-xs font-medium text-success">
            <CheckIcon aria-hidden className="size-3.5" />
            {t("accessories.productAdded")}
          </p>
          <p className="line-clamp-2 text-sm font-medium text-foreground">{addition.productName}</p>
          <p className="text-xs text-muted-foreground">
            {formatRentalPeriod(addition.startDate, addition.endDate, { timezone, locale })}
          </p>
        </div>
      </div>
      <Button type="button" variant="outline" className="w-full max-sm:h-11" onClick={openCart}>
        {t("advisor.viewCart")}
      </Button>
    </div>
  );
};
