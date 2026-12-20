"use client";

import { useState } from "react";

import {
  Check,
  ChevronRight,
  ChevronsUpDown,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Badge,
  Button,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { ACTIVE_FILTER_CONTROL } from "@/components/dashboard/shared/filter-states";

export interface CategoryFilterOption {
  id: string;
  name: string;
  productCount?: number;
}

interface CategoryFilterComboboxProps {
  categories: CategoryFilterOption[];
  isLoading: boolean;
  autoFocus?: boolean;
  selectedCategoryIds: string[];
  onChange: (categoryIds: string[]) => void;
  /** Opens the category manager: the filter is the page's only categories entry. */
  onManageCategories?: () => void;
  /** One category's ⋯: the same Edit / Delete as in the category manager. */
  onCategoryAction?: (action: "edit" | "delete", categoryId: string) => void;
}

export const CategoryFilterCombobox = ({
  categories,
  isLoading,
  autoFocus = true,
  selectedCategoryIds,
  onChange,
  onManageCategories,
  onCategoryAction,
}: CategoryFilterComboboxProps) => {
  const t = useTranslations("dashboard.products");
  const tRoot = useTranslations();
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const selectedIds = new Set(selectedCategoryIds);
  const filteredCategories = categories.filter((category) =>
    category.name.toLowerCase().includes(searchQuery.trim().toLowerCase()),
  );

  const toggleCategory = (categoryId: string) => {
    const next = new Set(selectedIds);
    if (next.has(categoryId)) {
      next.delete(categoryId);
    } else {
      next.add(categoryId);
    }

    onChange(categories.filter((category) => next.has(category.id)).map((category) => category.id));
  };

  const selectedCategories = categories.filter((category) => selectedIds.has(category.id));
  const triggerLabel =
    selectedIds.size === 0
      ? t("allCategories")
      : selectedCategories.length === 1
        ? selectedCategories[0].name
        : t("categoriesSelected", { count: selectedIds.size });

  return (
    <Popover modal={autoFocus ? undefined : false} open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-demo-target="products-category-filter"
        render={
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label={t("filterByCategory")}
            disabled={isLoading && categories.length === 0}
            className={cn(
              "group h-11 w-full justify-between sm:h-9 sm:w-50 [&>span]:min-w-0 [&>span]:first:w-full",
              // Tinted while categories narrow the list, so it shows closed.
              selectedIds.size > 0 && ACTIVE_FILTER_CONTROL,
            )}
          />
        }
      >
        <span className="flex-1 truncate text-start">{triggerLabel}</span>
        <ChevronsUpDown
          data-slot="icon"
          className="size-4 shrink-0 opacity-70 transition-opacity group-hover:opacity-100"
        />
      </PopoverTrigger>
      <PopoverContent
        initialFocus={autoFocus ? undefined : false}
        finalFocus={autoFocus ? undefined : false}
        align="start"
        className="w-72 p-zero pt-xs *:p-zero"
      >
        <Command open items={filteredCategories} filter={null}>
          <CommandInput
            autoFocus={autoFocus}
            placeholder={t("searchCategories")}
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
          <CommandEmpty>
            {categories.length === 0 ? t("form.noCategories") : t("noCategoriesFound")}
          </CommandEmpty>
          <CommandList className="max-h-80 not-empty:pt-zero">
            <CommandGroup>
              {filteredCategories.map((category) => {
                const isSelected = selectedIds.has(category.id);

                return (
                  <CommandItem
                    key={category.id}
                    data-product-category={category.id}
                    value={category.id}
                    onClick={() => toggleCategory(category.id)}
                    className="flex items-center gap-s"
                  >
                    {/* The name leads with no gap kept for a check; the
                        check, the count and its ⋯ close the row as one
                        trailing group (the menus' end column). */}
                    <span className="min-w-0 flex-1 truncate">{category.name}</span>
                    <span className="flex shrink-0 items-center gap-xs">
                      {isSelected && <Check aria-hidden="true" className="size-4 shrink-0" />}
                      {category.productCount !== undefined && (
                        <Badge variant="secondary" className="tabular-nums">
                          {category.productCount}
                        </Badge>
                      )}
                      {onCategoryAction && (
                        <CategoryActionsMenu
                          label={tRoot("categories.actionsFor", { name: category.name })}
                          editLabel={tRoot("common.edit")}
                          deleteLabel={tRoot("common.delete")}
                          onAction={(action) => {
                            setOpen(false);
                            onCategoryAction(action, category.id);
                          }}
                        />
                      )}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
        {(selectedIds.size > 0 || onManageCategories) && (
          <div className="flex flex-col gap-xxs edge-t-s p-xs">
            {selectedIds.size > 0 && (
              <Button
                data-demo-target="products-clear-categories"
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={() => onChange([])}
              >
                {t("allCategories")}
              </Button>
            )}
            {/* Same footer as the product form's category picker */}
            {onManageCategories && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-between text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setOpen(false);
                  onManageCategories();
                }}
              >
                <span className="flex items-center gap-xs">
                  <FolderOpen data-slot="icon" className="size-4" />
                  {t("form.manageCategories")}
                </span>
                <ChevronRight data-slot="icon" className="size-4 text-muted-foreground" />
              </Button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};

/**
 * A category's ⋯ inside the filter list. The list prevents the default of
 * pointerdown (to keep the search focused), so the browser sends no mousedown
 * and the menu trigger never opens by itself: it opens on click instead.
 * Clicks stop here, so they never toggle the category.
 */
const CategoryActionsMenu = ({
  label,
  editLabel,
  deleteLabel,
  onAction,
}: {
  label: string;
  editLabel: string;
  deleteLabel: string;
  onAction: (action: "edit" | "delete") => void;
}) => {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="-me-xs flex"
      onClick={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onMouseUp={(event) => event.stopPropagation()}
    >
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="size-6 text-muted-foreground hover:text-foreground"
              aria-label={label}
              onClick={() => setOpen(true)}
            />
          }
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => onAction("edit")}>
            <Pencil className="size-4" />
            {editLabel}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => onAction("delete")}
          >
            <Trash2 className="size-4" />
            {deleteLabel}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
};
