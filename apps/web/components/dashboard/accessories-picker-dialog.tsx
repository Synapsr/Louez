"use client";

import { useMemo, useState } from "react";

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
import { CheckIcon } from "@louez/ui/icons";
import { cn, formatCurrency } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { SearchInput } from "@/components/ui/search-input";
import { useFormatLocale } from "@/hooks/use-format-locale";

interface AccessoryOption {
  id: string;
  name: string;
  price: string;
  images: string[] | null;
}

interface AccessoriesPickerDialogProps {
  options: AccessoryOption[];
  selectedIds: string[];
  onToggle: (productId: string) => void;
  currency: string;
  disabled?: boolean;
  /**
   * Opened from outside: the button that adds an accessory moves with the
   * list's state (empty state, section title), the dialog stays put, so
   * choosing the first accessory never closes it.
   */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Catalog picker for product accessories. Selected products stay in the list
 * with a checked row instead of disappearing, so adding several in a row never
 * makes the list jump under the cursor and a mis-click is undone on the spot.
 */
export const AccessoriesPickerDialog = ({
  options,
  selectedIds,
  onToggle,
  currency,
  disabled = false,
  open,
  onOpenChange,
}: AccessoriesPickerDialogProps) => {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.products.form");
  const tCommon = useTranslations("common");
  const [search, setSearch] = useState("");

  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);

  // Links pointing at a product that left the catalog are invisible here, so
  // the footer only counts what the list can actually show.
  const selectedCount = useMemo(
    () => options.filter((option) => selected.has(option.id)).length,
    [options, selected],
  );

  const filteredOptions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return options;
    return options.filter((option) => option.name.toLowerCase().includes(query));
  }, [options, search]);

  const handleOpenChange = (nextOpen: boolean) => {
    onOpenChange(nextOpen);
    if (!nextOpen) setSearch("");
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/* Wide for a long catalog, and a plain header: a dense list keeps its
          room for rows rather than 176px of Ciel (DA.md, dense dialogs). */}
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("selectAccessories")}</DialogTitle>
          <DialogDescription>{t("selectAccessoriesDescription")}</DialogDescription>
          <SearchInput
            groupClassName="mt-2"
            placeholder={t("searchProducts")}
            clearLabel={t("clearSearch")}
            enableShortcut={false}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onClear={() => setSearch("")}
          />
        </DialogHeader>

        {/* Rows hang their 6px inset into the panel's 24px gutter, so the
            thumbnail lines up with the title and the hover fills the row. */}
        <DialogPanel className="px-[calc(var(--space-xxl)-var(--space-s))]">
          {filteredOptions.length === 0 ? (
            <p className="text-muted-foreground py-[calc(var(--space-xxl)*4/3)] text-center text-body-m">
              {search ? t("noProductsFound") : t("noProductsAvailable")}
            </p>
          ) : (
            <ul className="space-y-xxs">
              {filteredOptions.map((option) => {
                const isSelected = selected.has(option.id);

                return (
                  <li key={option.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      disabled={disabled}
                      onClick={() => onToggle(option.id)}
                      className={cn(
                        "flex w-full items-center gap-l",
                        // 6px all round; the 6px thumbnail inside a 12px
                        // row keeps the corners concentric. The 4:3
                        // thumbnail (36px high) sets every row's height.
                        "corner-l p-s",
                        "text-left",
                        "transition-colors",
                        "hover:bg-muted focus-visible:ring-ring/50 focus-visible:ring-1 focus-visible:outline-none",
                        "disabled:pointer-events-none disabled:opacity-64",
                        isSelected && "bg-muted/64",
                      )}
                    >
                      <ProductImage
                        src={option.images?.[0]}
                        alt={option.name}
                        sizes="48px"
                        containerClassName="h-9 shrink-0 rounded-[var(--radius-s)]"
                      />

                      <span className="min-w-0 flex-1 truncate text-body-m font-medium">
                        {option.name}
                      </span>

                      <span className="text-muted-foreground shrink-0 text-end text-body-m tabular-nums">
                        {formatCurrency(parseFloat(option.price), currency, formatLocale)}
                      </span>

                      <span
                        aria-hidden
                        className={cn(
                          "flex size-5 shrink-0 items-center justify-center",
                          "corner-full edge-s",
                          "transition-colors",
                          isSelected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-input text-transparent",
                        )}
                      >
                        <CheckIcon className="size-3" />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </DialogPanel>

        <DialogFooter>
          <p className="text-muted-foreground self-center text-center text-body-m sm:me-auto">
            {t("accessoriesSelectedCount", { count: selectedCount })}
          </p>
          <Button type="button" onClick={() => handleOpenChange(false)}>
            {tCommon("done")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
