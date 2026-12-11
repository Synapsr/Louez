"use client";

import Link from "next/link";

import { ChevronsUpDown, Pencil as PencilIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import type { StockKindChangeBlocker } from "@louez/db";
import {
  Button,
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "@louez/ui";
import { ArrowRightIcon, InfoCircleIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { getReservationDetailHref } from "@/lib/product-analytics/reservation-analytics";

import { useProductKindLabels } from "../hooks/use-product-kind-labels";
import type { ProductFormComponentApi, ProductFormValues } from "../types";
import type { StockOption } from "../utils/util.product-kind-choices";
import { useStockOptionChooser } from "./product-form-stock-choice";
import { STOCK_OPTION_ICONS } from "./product-kind.constants";

const STOCK_OPTIONS: StockOption[] = ["quantity", "units", "consumable", "untracked"];

interface ProductFormStockSwitchProps {
  form: ProductFormComponentApi;
  watchedValues: ProductFormValues;
  productId?: string;
  stockKindChangeBlockers: StockKindChangeBlocker[];
  disabled?: boolean;
  /**
   * `button`: the answer in the card header (creation). `block`: the answer
   * as the card's first block, the question, the option's icon, name and
   * description, the whole of it opening the menu (the product page).
   */
  variant?: "button" | "block";
}

/**
 * The stock answer once given, in the card header: its icon and name, with the
 * up-down chevrons of a switch (as the store switcher). It opens the same four
 * options as the cards, each with its icon, its line and what it changes, so
 * changing the method no longer sends the card back to the question.
 */
export const ProductFormStockSwitch = ({
  form,
  watchedValues,
  productId,
  stockKindChangeBlockers,
  disabled = false,
  variant = "button",
}: ProductFormStockSwitchProps) => {
  const t = useTranslations("dashboard.products.form");
  const tCommon = useTranslations("common");
  const labels = useProductKindLabels();
  const { current, choose, noteFor, isBlocked, confirmDialog } = useStockOptionChooser({
    form,
    watchedValues,
    stockKindChangeBlockers,
  });

  const descriptions: Record<StockOption, string> = {
    quantity: t("unitTracking.modeQuantityDescription"),
    units: t("unitTracking.modeUnitsDescription"),
    consumable: t("stockKindConsumableDescription"),
    untracked: t("stockKindUntrackedDescription"),
  };
  const CurrentIcon = STOCK_OPTION_ICONS[current];

  return (
    <>
      <Menu>
        {variant === "block" ? (
          // The answer said plainly, and one named button to change it: a
          // « Modifier » reads better than a switch's chevrons for whom the
          // app is new.
          <div className={cn(
            "flex flex-wrap items-center gap-x-xl gap-y-l",
            "corner-l edge-s p-xl",
            "border-primary/25 bg-primary/5",
          )}>
            <span
              aria-hidden
              className={cn(
                "flex size-11 shrink-0 items-center justify-center",
                "corner-m",
                "bg-background text-primary shadow-hairline",
              )}
            >
              <CurrentIcon className="size-5" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-xxs">
              <span className="text-muted-foreground text-body-s">{t("stockModeLabel")}</span>
              <span className="text-body-l font-heavy">{labels.stock[current]}</span>
              <span className="text-muted-foreground text-body-m">{descriptions[current]}</span>
            </span>
            <MenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled}
                  className="max-sm:w-full"
                  aria-label={t("choiceChange", { choice: labels.stock[current] })}
                />
              }
            >
              <PencilIcon data-slot="icon" className="size-4" />
              {tCommon("edit")}
            </MenuTrigger>
          </div>
        ) : (
          <MenuTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                aria-label={t("choiceChange", { choice: labels.stock[current] })}
              />
            }
          >
            <CurrentIcon className="text-primary size-4" />
            {labels.stock[current]}
            <ChevronsUpDown data-slot="icon" className="text-muted-foreground size-3.5" />
          </MenuTrigger>
        )}
        <MenuPopup align="end" className="w-80 max-w-[calc(100vw-2rem)]">
          {/* Reservations holding the stock kind: why the other options are
              out of reach, and where to settle them. */}
          {stockKindChangeBlockers.length > 0 ? (
            <>
              <MenuGroup>
                <MenuGroupLabel>{t("stockKindChangeBlockedTitle")}</MenuGroupLabel>
                {stockKindChangeBlockers.map((reservation) => (
                  <MenuItem
                    key={reservation.id}
                    render={
                      <Link
                        href={getReservationDetailHref(
                          reservation.id,
                          "product_detail",
                          productId ? `/dashboard/products/${productId}/edit` : undefined,
                        )}
                      />
                    }
                  >
                    {t("stockKindBlockingReservation", { number: reservation.number })}
                    <ArrowRightIcon className="text-muted-foreground ms-auto size-3.5" />
                  </MenuItem>
                ))}
              </MenuGroup>
              <MenuSeparator />
            </>
          ) : null}
          <MenuRadioGroup
            value={current}
            onValueChange={(value) => choose(value as StockOption)}
          >
            {STOCK_OPTIONS.map((option) => {
              const Icon = STOCK_OPTION_ICONS[option];
              const note = option === current ? undefined : noteFor(option);
              return (
                <MenuRadioItem
                  key={option}
                  value={option}
                  disabled={isBlocked(option)}
                  // A choice closes the menu, as a select does (radio items stay open by default).
                  closeOnClick
                  className="group/option items-start py-m"
                >
                  <span className="flex items-start gap-l">
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center",
                        "corner-s",
                        "bg-muted text-foreground",
                        "group-data-checked/option:bg-primary/10 group-data-checked/option:text-primary",
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="flex min-w-0 flex-col gap-xxs">
                      <span className="text-body-m">{labels.stock[option]}</span>
                      <span className="text-muted-foreground text-body-s font-regular">
                        {descriptions[option]}
                      </span>
                      {note ? (
                        <span className="text-foreground mt-xs flex items-start gap-s text-body-s font-regular">
                          <InfoCircleIcon className="text-info mt-px size-3.5 shrink-0" />
                          {note}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </MenuRadioItem>
              );
            })}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
      {confirmDialog}
    </>
  );
};
