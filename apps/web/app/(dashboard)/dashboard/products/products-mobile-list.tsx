"use client";

import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Badge, Card } from "@louez/ui";
import { cn } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";

import type { ProductActions } from "./[id]/hooks/use-product-actions";
import {
  ProductDragHandle,
  type ProductReorderBlock,
  useProductSortable,
} from "./product-drag-handle";
import { ProductRowMenu } from "./product-row-menu";
import { SectionToggle, type FoldableSection } from "./product-section-toggle";
import type { ProductListItem } from "./types";
import { formatListQuantity } from "./utils/util.product-list";
import { PRODUCT_STATUS_BADGE_VARIANTS } from "./utils/util.product-status";

interface ProductsMobileListProps {
  /** The list's sections: a titled section starts with its label, as in the table, and folds the same. */
  sections: FoldableSection[];
  /** Each card starts with a grip (inside the table's drag provider). */
  showsGrip?: boolean;
  /** The grips move their card: no sort nor grouping holds them. */
  canReorder?: boolean;
  /** Why the grips wait, faint: a tap on one brings the catalogue order back. */
  reorderBlock?: ProductReorderBlock;
  onRestoreOrder?: () => void;
  actions: ProductActions;
  canDelete: boolean;
  formatPrice: (price: string) => string;
  getLinkProps: (
    product: ProductListItem,
  ) => Pick<ComponentProps<typeof Link>, "href" | "prefetch" | "onClick">;
}

/**
 * The list on a phone: one card per product with what the table's hidden
 * columns hold (price, stock, status) under its name. The whole card opens
 * the product; the category is the filter's business, or the section's.
 */
export const ProductsMobileList = ({
  sections,
  showsGrip = false,
  canReorder = false,
  reorderBlock,
  onRestoreOrder,
  actions,
  canDelete,
  formatPrice,
  getLinkProps,
}: ProductsMobileListProps) => {
  const t = useTranslations("dashboard.products");
  const tForm = useTranslations("dashboard.products.form");
  const rows = sections.flatMap((section) => [
    ...(section.category !== undefined ? [{ kind: "section" as const, section }] : []),
    ...(section.isExpanded ? section.products : []).map((product) => ({
      kind: "product" as const,
      product,
    })),
  ]);
  let index = -1;

  return (
    <Card render={<ul />} className="divide-y overflow-hidden">
      {rows.map((row) => {
        if (row.kind === "section") {
          const { section } = row;
          return (
            <li key={`section:${section.id}`} className="bg-muted/30 active:bg-muted/60">
              <SectionToggle section={section} className="min-h-11 px-l py-s text-body-s" />
            </li>
          );
        }
        const { product } = row;
        const status = product.status || "draft";
        index += 1;

        return (
          <SortableItem
            key={product.id}
            id={product.id}
            index={index}
            showsGrip={showsGrip}
            canReorder={canReorder}
            reorderBlock={reorderBlock}
            onRestoreOrder={onRestoreOrder}
          >
            <ProductImage
              src={product.images?.[0]}
              alt={product.name}
              sizes="48px"
              containerClassName="size-12 shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-xs">
              <Link
                {...getLinkProps(product)}
                data-product-open={product.id}
                className="line-clamp-2 font-medium outline-none before:absolute before:inset-0"
              >
                {product.name}
              </Link>
              <p className="text-muted-foreground flex flex-wrap items-center gap-x-s gap-y-xs text-body-m">
                <span className="font-medium text-foreground tabular-nums">
                  <span className="sr-only">{t("price")} : </span>
                  {formatPrice(product.price)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  <span className="sr-only">{t("quantity")} : </span>
                  {product.stockKind === "untracked"
                    ? tForm("stockKindUntracked")
                    : formatListQuantity(product)}
                </span>
                <span aria-hidden="true">·</span>
                <Badge variant={PRODUCT_STATUS_BADGE_VARIANTS[status]}>
                  {t(`status.${status}`)}
                </Badge>
              </p>
            </div>
            <ProductRowMenu
              product={product}
              actions={actions}
              canDelete={canDelete}
              triggerClassName="relative size-11 shrink-0"
            />
          </SortableItem>
        );
      })}
    </Card>
  );
};

/** One card; with reordering on, a grip above the card's link moves it. */
const SortableItem = ({
  id,
  index,
  showsGrip,
  canReorder,
  reorderBlock,
  onRestoreOrder,
  children,
}: {
  id: string;
  index: number;
  showsGrip: boolean;
  canReorder: boolean;
  reorderBlock?: ProductReorderBlock;
  onRestoreOrder?: () => void;
  children: ReactNode;
}) => {
  const { ref, handleRef, isDragging } = useProductSortable(id, index, !canReorder);

  return (
    <li
      ref={canReorder ? ref : undefined}
      className={cn(
        "relative flex items-center gap-l",
        "py-l ps-l pe-xs",
        "transition-colors",
        "has-[a:focus-visible]:bg-muted active:bg-muted",
        showsGrip && "ps-xs",
        isDragging && "z-30 bg-background shadow-raised",
      )}
    >
      {showsGrip && (
        // Above the link that covers the card, so a press here never opens it.
        // Held by a sort or the grouping, it stays, faint: a tap brings the
        // catalogue order back, so a phone always has a way to reorder.
        <ProductDragHandle
          handleRef={handleRef}
          blocked={reorderBlock}
          onBlockedClick={onRestoreOrder}
          className={cn(
            "relative z-10 -me-m size-8 shrink-0",
            !reorderBlock && "text-muted-foreground/85",
          )}
        />
      )}
      {children}
    </li>
  );
};
