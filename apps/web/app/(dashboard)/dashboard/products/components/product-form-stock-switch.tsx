"use client";

import Link from "next/link";

import { ChevronsUpDown } from "lucide-react";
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
}: ProductFormStockSwitchProps) => {
  const t = useTranslations("dashboard.products.form");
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
                  className="group/option items-start py-2"
                >
                  <span className="flex items-start gap-3">
                    <span
                      aria-hidden
                      className={cn(
                        "bg-muted text-foreground flex size-8 shrink-0 items-center justify-center rounded-md",
                        "group-data-checked/option:bg-primary/10 group-data-checked/option:text-primary",
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm">{labels.stock[option]}</span>
                      <span className="text-muted-foreground text-xs font-normal">
                        {descriptions[option]}
                      </span>
                      {note ? (
                        <span className="text-foreground mt-1 flex items-start gap-1.5 text-xs font-normal">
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
