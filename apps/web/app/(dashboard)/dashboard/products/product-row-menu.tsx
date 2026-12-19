"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Archive, Copy, Eye, EyeOff, MoreHorizontal, Pencil, Trash2 } from "lucide-react";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@louez/ui";

import type { ActionableProduct, ProductActions } from "./[id]/hooks/use-product-actions";

interface ProductRowMenuProps {
  product: ActionableProduct & { name: string };
  actions: ProductActions;
  /** The member may delete products: otherwise the delete action is hidden. */
  canDelete: boolean;
  triggerClassName?: string;
}

/** "…" of a product in the list, on the desktop row and the phone card alike. */
export const ProductRowMenu = ({
  product,
  actions,
  canDelete,
  triggerClassName,
}: ProductRowMenuProps) => {
  const t = useTranslations("dashboard.products");
  const tCommon = useTranslations("common");
  const isActive = product.status === "active";
  const isArchived = product.status === "archived";
  // This row's action is running: its ⋯ turns into the wait, the others only grey.
  const isPending = actions.pendingProductId === product.id;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={tCommon("actions")}
        render={
          <Button
            variant="ghost"
            size="icon"
            className={triggerClassName}
            disabled={actions.readOnly || actions.isLoading}
            isPending={isPending}
          />
        }
      >
        <MoreHorizontal className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {/* Straight to the Produit tab: `/edit` only redirects there, after a blank page. */}
        <DropdownMenuItem
          render={<Link href={`/dashboard/products/${product.id}#section-product`} />}
        >
          <Pencil className="mr-m h-4 w-4" />
          {tCommon("edit")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => actions.handleDuplicate(product)}>
          <Copy className="mr-m h-4 w-4" />
          {t("duplicate")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {!isActive && (
          <DropdownMenuItem onClick={() => actions.setStatus(product, "active")}>
            <Eye className="mr-m h-4 w-4" />
            {t("publish")}
          </DropdownMenuItem>
        )}
        {/* An archived product comes back as a draft too, off the storefront. */}
        {(isActive || isArchived) && (
          <DropdownMenuItem onClick={() => actions.setStatus(product, "draft")}>
            <EyeOff className="mr-m h-4 w-4" />
            {t("unpublish")}
          </DropdownMenuItem>
        )}
        {!isArchived && (
          <DropdownMenuItem onClick={() => actions.requestArchive(product)}>
            <Archive className="mr-m h-4 w-4" />
            {t("archive")}
          </DropdownMenuItem>
        )}
        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => actions.requestDelete(product)}
            >
              <Trash2 className="mr-m h-4 w-4" />
              {tCommon("delete")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
