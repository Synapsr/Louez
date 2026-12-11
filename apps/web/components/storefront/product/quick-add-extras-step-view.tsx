"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Button, DialogClose, DialogFooter, DialogPanel } from "@louez/ui";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@louez/ui/components/carousel";
import { cn } from "@louez/utils";

import type { StorefrontCatalogProduct } from "@/lib/storefront/storefront.types";
import { selectRequiredAccessories } from "@/lib/utils/cart-required-accessories";

import { ExtrasList } from "./extras-list";
import { ProductCard } from "./product-card";
import { type ProductCardPeriod, selectOfferableExtras } from "./util.product-card";

interface QuickAddExtrasStepProps {
  /** The product just added. */
  product: StorefrontCatalogProduct;
  period: ProductCardPeriod | null;
  quantity?: number;
  /** Extras added or not, the visitor is done here. */
  onDone: () => void;
  cartProductIds: ReadonlySet<string>;
  onAddExtras: (extras: StorefrontCatalogProduct[]) => void;
}

/**
 * The accessories that go with a product just added: the required ones
 * the cart already carries, listed as such, and the optional ones offered
 * as the same product cards, side by side.
 */
export const QuickAddExtrasStepView = ({
  product,
  period,
  quantity = 1,
  onDone,
  cartProductIds,
  onAddExtras,
}: QuickAddExtrasStepProps) => {
  const t = useTranslations("storefront.accessories");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());

  const extras = selectOfferableExtras(product.accessories, cartProductIds);
  const required = selectRequiredAccessories(product.accessories ?? []);

  const addExtras = () => {
    onAddExtras(extras.filter((extra) => selectedIds.has(extra.id)));
    onDone();
  };

  const toggle = (id: string) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
      <DialogPanel className="flex flex-col gap-xl">
        {required.length > 0 ? (
          <div className="flex flex-col gap-m">
            <ExtrasList
              accessories={required}
              cartProductIds={cartProductIds}
              onToggle={toggle}
              quantity={quantity}
              selectedIds={selectedIds}
            />
            <p className="text-muted-foreground text-body-s">{t("requiredIncluded")}</p>
          </div>
        ) : null}

        {extras.length > 0 ? (
          <Carousel opts={{ align: "start", containScroll: "trimSnaps" }}>
            <CarouselContent className="-ml-l">
              {extras.map((extra) => (
                <CarouselItem
                  data-extra-id={extra.id}
                  key={extra.id}
                  className="basis-1/2 pl-l sm:basis-1/3"
                >
                  <ProductCard
                    period={period}
                    product={extra}
                    selection={{
                      selected: selectedIds.has(extra.id),
                      onToggle: () => toggle(extra.id),
                    }}
                  />
                </CarouselItem>
              ))}
            </CarouselContent>
            {/* Inside the viewport, and gone entirely when there is nothing to scroll. */}
            <CarouselPrevious className="left-2 disabled:hidden" />
            <CarouselNext className="right-2 disabled:hidden" />
          </Carousel>
        ) : null}
      </DialogPanel>

      <DialogFooter variant="bare" className={cn(selectedIds.size > 0 && "sm:justify-between")}>
        {/* Nothing ticked: continuing is the action, so it takes the primary slot. */}
        <DialogClose render={<Button variant={selectedIds.size === 0 ? "default" : "ghost"} />}>
          {t("continueWithout")}
        </DialogClose>
        {selectedIds.size > 0 ? (
          <Button data-demo-target="extras-confirm" onClick={addExtras}>
            {t("addToCart", { count: selectedIds.size })}
          </Button>
        ) : null}
      </DialogFooter>
    </>
  );
};
