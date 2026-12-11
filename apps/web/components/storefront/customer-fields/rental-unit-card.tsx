"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";

import { ProductImage } from "@/components/product/product-image";

interface RentalUnitCardProps {
  productName: string;
  productImage: string | null;
  /** 0-based. */
  unitIndex: number;
  quantity: number;
  /** Right of the product name: a badge, a button. */
  aside?: ReactNode;
  children: ReactNode;
}

/**
 * One rented unit: which product, which one of the line ("1 / 2", only when
 * there are several), then what is asked about it.
 */
export const RentalUnitCard = ({
  productName,
  productImage,
  unitIndex,
  quantity,
  aside,
  children,
}: RentalUnitCardProps) => {
  const t = useTranslations("storefront.customerFields");

  return (
    <div className="flex flex-col gap-xl corner-xl bg-muted p-xl">
      <div className="flex items-center gap-l">
        <ProductImage
          src={productImage}
          alt={productName}
          sizes="56px"
          containerClassName="h-12 shrink-0 bg-background"
        />
        <p className="min-w-0 flex-1 truncate font-medium">{productName}</p>
        {quantity > 1 && (
          // bg-background: the tertiary grey is nearly the card's bg-muted.
          <Badge variant="tertiary" className="bg-background tabular-nums">
            {t("unitCounter", { index: unitIndex + 1, count: quantity })}
          </Badge>
        )}
        {aside}
      </div>
      {children}
    </div>
  );
};
