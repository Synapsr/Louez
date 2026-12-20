"use client";

/**
 * The actions a season carries and its save indicator. Each season's actions
 * sit on its row of the rates menu (« Tarifs de base » and the seasons).
 */

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Check, Copy, MoreHorizontal, Pencil, Trash2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Spinner,
  toastManager,
} from "@louez/ui";

import { orpc } from "@/lib/orpc/react";

import type { SeasonalPricingData } from "../types";
import type { SeasonalSaveStatus } from "./use-seasonal-pricing-draft";
import { seasonalPricingErrorMessage } from "./util.seasonal-pricing-error";

export function SeasonalSaveIndicator({ status }: { status: SeasonalSaveStatus }) {
  const t = useTranslations("dashboard.products.form");
  if (status === "idle") return null;
  return (
    <span className="text-muted-foreground flex shrink-0 items-center gap-s text-body-s">
      {status === "saving" ? (
        <>
          <Spinner className="h-3 w-3" />
          {t("savingPeriod")}
        </>
      ) : (
        <>
          <Check className="h-3 w-3 text-success" />
          {t("periodSaved")}
        </>
      )}
    </span>
  );
}

/**
 * What can be done to a season — edit its name and dates, duplicate it a year
 * later, delete it — offered on its row of the rates menu. The confirmation
 * and the requests live here, with the card, not in the menu: the menu closes
 * when an action is chosen, and would take an open dialog with it.
 */
export function useSeasonalPeriodActions({
  onDeleted,
  onDuplicated,
  onBeforeDuplicate,
}: {
  onDeleted: (period: SeasonalPricingData) => void;
  onDuplicated: (newId: string) => void;
  onBeforeDuplicate: () => Promise<void>;
}) {
  const t = useTranslations("dashboard.products.form");
  const tErrors = useTranslations("errors");
  const [pendingDelete, setPendingDelete] = useState<SeasonalPricingData | null>(null);
  const duplicateMutation = useMutation(
    orpc.dashboard.products.duplicateSeasonalPricing.mutationOptions(),
  );
  const deleteMutation = useMutation(
    orpc.dashboard.products.deleteSeasonalPricing.mutationOptions(),
  );
  const isPending = duplicateMutation.isPending || deleteMutation.isPending;

  const duplicate = async (period: SeasonalPricingData) => {
    // Whatever is still pending in the debounce belongs in the copy.
    await onBeforeDuplicate();
    try {
      const copy = await duplicateMutation.mutateAsync({ id: period.id });
      toastManager.add({ title: t("seasonDuplicated"), type: "success" });
      onDuplicated(copy.id);
    } catch (error) {
      toastManager.add({ title: seasonalPricingErrorMessage(error, t, tErrors), type: "error" });
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    try {
      await deleteMutation.mutateAsync({ id: pendingDelete.id });
      onDeleted(pendingDelete);
      setPendingDelete(null);
    } catch (error) {
      toastManager.add({ title: seasonalPricingErrorMessage(error, t, tErrors), type: "error" });
    }
  };

  const dialog = (
    <AlertDialog
      open={pendingDelete !== null}
      onOpenChange={(open) => {
        if (!open) setPendingDelete(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogIcon tone="destructive">
            <Trash2 />
          </AlertDialogIcon>
          <AlertDialogTitle>{t("deleteSeasonTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("deleteSeasonDescription", { name: pendingDelete?.name ?? "" })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter variant="stacked">
          <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
            {t("cancel")}
          </AlertDialogClose>
          <Button variant="destructive" size="xl" onClick={handleDelete} disabled={isPending}>
            {t("deleteSeason")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { duplicate, requestDelete: setPendingDelete, isPending, dialog };
}

/** A season's own menu, at the end of its row. */
export function SeasonalPeriodActionsButton({
  onEdit,
  onDuplicate,
  onDelete,
  canDelete = true,
  disabled,
}: {
  /** Left out where the season's dates carry their own « Modifier » link. */
  onEdit?: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** The member may delete seasons: otherwise the delete action is hidden. */
  canDelete?: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations("dashboard.products.form");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground shrink-0"
            disabled={disabled}
            aria-label={t("seasonActions")}
          />
        }
      >
        <MoreHorizontal className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onEdit ? (
          <DropdownMenuItem onClick={onEdit}>
            <Pencil className="mr-m h-4 w-4" />
            {t("editPeriodMetadata")}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={onDuplicate}>
          <Copy className="mr-m h-4 w-4" />
          {t("duplicateSeason")}
        </DropdownMenuItem>
        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={onDelete}
            >
              <Trash2 className="mr-m h-4 w-4" />
              {t("deleteSeason")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
