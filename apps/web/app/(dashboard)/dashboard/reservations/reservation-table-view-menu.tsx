"use client";

import { useEffect, useRef, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Columns3, RotateCcw, Save } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Checkbox,
  Label,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  toastManager,
} from "@louez/ui";
import { HelpCircleIcon } from "@louez/ui/icons";
import type { ReservationListColumn, ReservationListSettings } from "@louez/types";
import { cn } from "@louez/utils";

import { LIST_CONTROL } from "@/components/dashboard/shared/list-toolbar";
import { useStoreHasPermission } from "@/contexts/store-context";
import { apiErrorText } from "@/lib/orpc/errors";
import { settingsMutations } from "@/lib/queries/settings.queries";

import { isOnlyVisibleColumn, moveColumn, setColumnVisible } from "./util.reservation-table-layout";

/** The control of a column's line that keeps the focus once the column moved. */
type MoveControl = "toggle" | "up" | "down";

interface ReservationTableViewMenuProps {
  layout: ReservationListSettings;
  /** Whether the member's layout differs from the store's default. */
  isOwnLayout: boolean;
  onChange: (layout: ReservationListSettings) => void;
  onReset: () => void;
  /** The store's default, just saved from this layout. */
  onSavedAsDefault: (layout: ReservationListSettings) => void;
}

/**
 * The table's « View »: which columns show and in which order, kept for the
 * member on this browser; back to the store's default; and, for a member who
 * manages the settings, this layout as the store's default. A column moves
 * with its arrows, or Alt + ↑ / ↓ on its box; the focus stays on it and its
 * new place is announced.
 */
export const ReservationTableViewMenu = ({
  layout,
  isOwnLayout,
  onChange,
  onReset,
  onSavedAsDefault,
}: ReservationTableViewMenuProps) => {
  const t = useTranslations("dashboard.reservations.table");
  const tErrors = useTranslations("errors");
  const canSaveDefault = useStoreHasPermission("manage_settings");
  const [announcement, setAnnouncement] = useState("");
  const lines = useRef(new Map<ReservationListColumn, HTMLLIElement>());
  const focusAfterMove = useRef<{ id: ReservationListColumn; control: MoveControl } | null>(null);

  const saveDefault = useMutation({
    ...settingsMutations.updateReservationList(),
    onSuccess: ({ reservationList }) => {
      onSavedAsDefault(reservationList);
      toastManager.add({ title: t("savedDefault"), type: "success" });
    },
    onError: (error) => toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
  });

  // A moved line is put back in the list by React, which takes the focus
  // from it: it goes back to the control that moved it, or to the other
  // arrow once that one is at an end.
  useEffect(() => {
    const target = focusAfterMove.current;
    if (!target) return;
    focusAfterMove.current = null;
    const line = lines.current.get(target.id);
    const enabled = ":not([disabled]):not([data-disabled])";
    const control =
      line?.querySelector<HTMLElement>(`[data-control="${target.control}"]${enabled}`) ??
      line?.querySelector<HTMLElement>(`[data-control]${enabled}`);
    control?.focus();
  }, [layout]);

  const move = (id: ReservationListColumn, by: -1 | 1, control: MoveControl) => {
    const next = moveColumn(layout, id, by);
    if (next === layout) return;
    focusAfterMove.current = { id, control };
    setAnnouncement(
      t("moved", {
        column: t(`columns.${id}`),
        position: next.columns.findIndex((column) => column.id === id) + 1,
        count: next.columns.length,
      }),
    );
    onChange(next);
  };

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" className={LIST_CONTROL} />}>
        <Columns3 className="size-4" />
        {t("view")}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <div className="flex items-center justify-between gap-m p-xs">
          <PopoverTitle className="text-body-m">{t("columnsTitle")}</PopoverTitle>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t("helpLabel")}
                    className="text-muted-foreground"
                  />
                }
              >
                <HelpCircleIcon aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent className="max-w-64 text-pretty">{t("help")}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>

        <ul className="space-y-xxs">
          {layout.columns.map((column, index) => {
            const name = t(`columns.${column.id}`);
            return (
              <li
                key={column.id}
                ref={(line) => {
                  if (line) lines.current.set(column.id, line);
                  else lines.current.delete(column.id);
                }}
                className="flex items-center gap-xs"
              >
                <Label className="min-w-0 flex-1 gap-m px-xs py-xs">
                  <Checkbox
                    data-control="toggle"
                    checked={column.visible}
                    // The table always shows a column.
                    disabled={column.visible && isOnlyVisibleColumn(layout, column.id)}
                    onCheckedChange={(checked) =>
                      onChange(setColumnVisible(layout, column.id, checked))
                    }
                    aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                    onKeyDown={(event) => {
                      if (!event.altKey) return;
                      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                      event.preventDefault();
                      move(column.id, event.key === "ArrowUp" ? -1 : 1, "toggle");
                    }}
                  />
                  <span
                    className={cn(
                      "truncate text-body-m",
                      !column.visible && "text-muted-foreground",
                    )}
                  >
                    {name}
                  </span>
                </Label>
                <Button
                  data-control="up"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("moveUp", { column: name })}
                  disabled={index === 0}
                  onClick={() => move(column.id, -1, "up")}
                >
                  <ChevronUp aria-hidden="true" />
                </Button>
                <Button
                  data-control="down"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("moveDown", { column: name })}
                  disabled={index === layout.columns.length - 1}
                  onClick={() => move(column.id, 1, "down")}
                >
                  <ChevronDown aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
        <p aria-live="polite" className="sr-only">
          {announcement}
        </p>

        <div className="mt-s flex flex-col items-stretch gap-xxs edge-t-s border-border/70 pt-s">
          <Button
            variant="ghost"
            size="sm"
            className="justify-start"
            disabled={!isOwnLayout}
            onClick={onReset}
          >
            <RotateCcw aria-hidden="true" />
            {t("reset")}
          </Button>
          {canSaveDefault && (
            <Button
              variant="ghost"
              size="sm"
              className="justify-start"
              disabled={!isOwnLayout || saveDefault.isPending}
              isPending={saveDefault.isPending}
              onClick={() => saveDefault.mutate({ columns: layout.columns })}
            >
              <Save aria-hidden="true" />
              {t("saveDefault")}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
