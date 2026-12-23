"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { DragDropProvider, type DragEndEvent } from "@dnd-kit/react";
import { isSortable } from "@dnd-kit/react/sortable";
import { useMutation } from "@tanstack/react-query";
import { Columns3, RotateCcw, Save } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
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

import { LIST_CONTROL } from "@/components/dashboard/shared/list-toolbar";
import { useStoreHasPermission } from "@/contexts/store-context";
import { apiErrorText } from "@/lib/orpc/errors";
import { settingsMutations } from "@/lib/queries/settings.queries";

import { ReservationTableViewColumn } from "./reservation-table-view-column";
import { ReservationTableViewToggle } from "./reservation-table-view-toggle";
import { moveShownColumn, viewMenuColumns } from "./util.reservation-table-layout";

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
 * manages the settings, this layout as the store's default. A shown column
 * moves by its grip, dragged or with ↑ / ↓; its new place is announced. The
 * hidden ones wait at the bottom, without a grip.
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
  const moveHintId = useId();
  const [announcement, setAnnouncement] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const focusAfterMove = useRef<ReservationListColumn | null>(null);

  const saveDefault = useMutation({
    ...settingsMutations.updateReservationList(),
    onSuccess: ({ reservationList }) => {
      onSavedAsDefault(reservationList);
      toastManager.add({ title: t("savedDefault"), type: "success" });
    },
    onError: (error) => toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
  });

  // A line moved from the keyboard is put back in the list by React, which
  // takes the focus from its grip: it goes back there.
  useEffect(() => {
    const id = focusAfterMove.current;
    if (!id) return;
    focusAfterMove.current = null;
    list.current?.querySelector<HTMLElement>(`[data-column="${id}"] [data-grip]`)?.focus();
  }, [layout]);

  const columns = viewMenuColumns(layout);
  const shownCount = columns.filter((column) => column.visible).length;

  /** Moves the shown column at `from` to `to`, both among the shown ones: the column moved, if any. */
  const move = (from: number, to: number): ReservationListColumn | null => {
    const moving = columns[from];
    const next = moveShownColumn(layout, from, to);
    if (!moving || next === layout) return null;
    setAnnouncement(
      t("moved", { column: t(`columns.${moving.id}`), position: to + 1, count: shownCount }),
    );
    onChange(next);
    return moving.id;
  };

  const finishDrag = (event: DragEndEvent) => {
    if (event.canceled) return;
    const { source } = event.operation;
    if (!isSortable(source)) return;
    move(source.initialIndex, source.index);
  };

  const moveFromKeyboard = (index: number, event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    focusAfterMove.current = move(index, event.key === "ArrowUp" ? index - 1 : index + 1);
  };

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" className={LIST_CONTROL} />}>
        <Columns3 className="size-4" />
        {t("view")}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-76">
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

        <DragDropProvider onDragEnd={finishDrag}>
          <ul ref={list} className="space-y-xxs">
            {columns.map((column, index) =>
              column.visible ? (
                <ReservationTableViewColumn
                  key={column.id}
                  id={column.id}
                  index={index}
                  gripLabel={t("moveColumn", { column: t(`columns.${column.id}`) })}
                  gripHintId={moveHintId}
                  onGripKeyDown={(event) => moveFromKeyboard(index, event)}
                >
                  <ReservationTableViewToggle column={column} layout={layout} onChange={onChange} />
                </ReservationTableViewColumn>
              ) : (
                <li key={column.id} data-column={column.id} className="flex items-center gap-xxs">
                  {/* No grip: a hidden column has no place in the table. */}
                  <span aria-hidden="true" className="size-7 shrink-0" />
                  <ReservationTableViewToggle column={column} layout={layout} onChange={onChange} />
                </li>
              ),
            )}
          </ul>
        </DragDropProvider>
        <p id={moveHintId} hidden>
          {t("moveHint")}
        </p>
        <p aria-live="polite" className="sr-only">
          {announcement}
        </p>

        <div className="mt-s flex items-center justify-between gap-xs edge-t-s border-border/70 pt-s">
          <Button
            variant="ghost"
            size="sm"
            title={t("resetLabel")}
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
              title={t("saveDefaultLabel")}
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
