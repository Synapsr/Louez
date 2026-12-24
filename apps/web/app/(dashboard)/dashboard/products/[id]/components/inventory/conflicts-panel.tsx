"use client";

import { useMemo, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { AlertTriangle, CheckCircle2, ExternalLink } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { itemUnitRefusalDetailsSchema } from "@louez/api/contracts/reservation-actions";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
  AlertTitle,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toastManager,
} from "@louez/ui";
import { TriangleAlertIcon } from "@louez/ui/icons";

import { useStoreTimezone } from "@/contexts/store-context";
import { apiErrorCode, apiErrorDetails, apiErrorText } from "@/lib/orpc/errors";
import { invalidateProductInventory } from "@/lib/orpc/invalidation";
import { reservationsMutations } from "@/lib/queries/reservations.queries";
import { formatRentalPeriod } from "@/lib/utils/store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";

import type { InventoryConflict } from "./unit-types";

interface ConflictsPanelProps {
  conflicts: InventoryConflict[];
  fromUnitId: string;
}

type ResolutionState = "left" | "reassigned";

type BufferOverrideRequest = {
  conflict: InventoryConflict;
  toUnitId: string;
  failedUnitIds: string[];
};

export const ConflictsPanel = ({ conflicts, fromUnitId }: ConflictsPanelProps) => {
  const t = useTranslations("dashboard.inventory.conflicts");
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mutateAsync: reassignItemUnit } = useMutation(reservationsMutations.reassignItemUnit());
  const [selectedCandidates, setSelectedCandidates] = useState<Record<string, string>>({});
  const [resolutionByItemId, setResolutionByItemId] = useState<Record<string, ResolutionState>>({});
  const [pendingItemId, setPendingItemId] = useState<string | null>(null);
  const [bufferOverrideRequest, setBufferOverrideRequest] = useState<BufferOverrideRequest | null>(
    null,
  );

  const unresolvedCount = useMemo(
    () => conflicts.filter((conflict) => !resolutionByItemId[conflict.reservationItemId]).length,
    [conflicts, resolutionByItemId],
  );

  const getCandidateIdentifiers = (conflict: InventoryConflict, unitIds: string[]) => {
    return unitIds
      .map(
        (unitId) =>
          conflict.replacementCandidates.find((candidate) => candidate.id === unitId)?.identifier ??
          unitId,
      )
      .join(", ");
  };

  const handleReassign = async (
    conflict: InventoryConflict,
    options?: { overrideTurnoverBuffer?: boolean; toUnitId?: string },
  ) => {
    const toUnitId =
      options?.toUnitId ??
      selectedCandidates[conflict.reservationItemId] ??
      conflict.replacementCandidates[0]?.id;

    if (!toUnitId) {
      return;
    }

    setPendingItemId(conflict.reservationItemId);
    try {
      await reassignItemUnit({
        reservationItemId: conflict.reservationItemId,
        fromUnitId,
        toUnitId,
        overrideTurnoverBuffer: options?.overrideTurnoverBuffer,
      });

      setResolutionByItemId((current) => ({
        ...current,
        [conflict.reservationItemId]: "reassigned",
      }));
      toastManager.add({ title: t("reassignedToast"), type: "success" });
      await invalidateProductInventory(queryClient);
      router.refresh();
    } catch (error) {
      const failedUnitIds =
        itemUnitRefusalDetailsSchema.safeParse(apiErrorDetails(error)).data?.failedUnitIds ?? [];
      if (apiErrorCode(error) === "RESERVATION_ITEM_UNIT_BUFFER_CONFLICT") {
        setBufferOverrideRequest({ conflict, toUnitId, failedUnitIds });
        return;
      }
      toastManager.add({
        title:
          failedUnitIds.length > 0
            ? t("invalidUnitsToast", {
                identifiers: getCandidateIdentifiers(conflict, failedUnitIds),
              })
            : apiErrorText(error, tErrors, "invalidData"),
        type: "error",
      });
    } finally {
      setPendingItemId(null);
    }
  };

  const handleLeaveAsIs = (conflict: InventoryConflict) => {
    setResolutionByItemId((current) => ({
      ...current,
      [conflict.reservationItemId]: "left",
    }));
  };

  if (conflicts.length === 0) {
    return null;
  }

  return (
    <div className="space-y-l">
      <Alert variant="warning">
        <TriangleAlertIcon />
        <AlertTitle>
          <h4>{t("title")}</h4>
        </AlertTitle>
        <AlertDescription>{t("description", { count: unresolvedCount })}</AlertDescription>
      </Alert>

      <div className="space-y-l">
        {conflicts.map((conflict) => {
          const resolution = resolutionByItemId[conflict.reservationItemId];
          const selectedCandidateId =
            selectedCandidates[conflict.reservationItemId] ??
            conflict.replacementCandidates[0]?.id ??
            "";
          const isPending = pendingItemId === conflict.reservationItemId;

          return (
            <div key={conflict.reservationItemId} className="bg-background corner-s edge-s p-l">
              <div className="flex flex-col gap-m sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-xs">
                  {/* A dashboard session always sees the booking; the API leaves
                      its id and number out for a connection that may not. */}
                  {conflict.reservationId ? (
                    <div className="flex flex-wrap items-center gap-m">
                      <Link
                        href={`/dashboard/reservations/${conflict.reservationId}`}
                        className="font-medium hover:underline"
                      >
                        {t("reservation", {
                          number: conflict.reservationNumber ?? "",
                        })}
                      </Link>
                      <ExternalLink className="text-muted-foreground h-3.5 w-3.5" />
                    </div>
                  ) : null}
                  <p className="text-muted-foreground text-body-m">
                    {formatRentalPeriod(conflict.startDate, conflict.endDate, {
                      timezone,
                      locale: formatLocale,
                    })}
                  </p>
                  <p className="text-muted-foreground text-body-m">
                    {conflict.customerName ?? t("unknownCustomer")}
                  </p>
                </div>

                {resolution ? (
                  <div className="text-muted-foreground flex items-center gap-xs text-body-m">
                    <CheckCircle2 className="h-4 w-4 text-success" />
                    {resolution === "reassigned" ? t("reassigned") : t("leftAsIs")}
                  </div>
                ) : null}
              </div>

              {!resolution ? (
                <div className="mt-l flex flex-col gap-m sm:flex-row">
                  <Select
                    value={selectedCandidateId}
                    onValueChange={(value) => {
                      if (value === null) return;
                      setSelectedCandidates((current) => ({
                        ...current,
                        [conflict.reservationItemId]: value,
                      }));
                    }}
                  >
                    <SelectTrigger
                      className="sm:w-[220px]"
                      disabled={conflict.replacementCandidates.length === 0}
                    >
                      <SelectValue placeholder={t("replacementUnit")}>
                        {conflict.replacementCandidates.find(
                          (candidate) => candidate.id === selectedCandidateId,
                        )?.identifier ?? t("noCandidates")}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {conflict.replacementCandidates.map((candidate) => (
                        <SelectItem
                          key={candidate.id}
                          value={candidate.id}
                          label={candidate.identifier}
                        >
                          {candidate.identifier}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    onClick={() => handleReassign(conflict)}
                    isPending={isPending}
                    disabled={conflict.replacementCandidates.length === 0}
                  >
                    {t("reassign")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleLeaveAsIs(conflict)}
                    disabled={isPending}
                  >
                    {t("leaveAsIs")}
                  </Button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <AlertDialog
        open={Boolean(bufferOverrideRequest)}
        onOpenChange={(open) => {
          if (!open) {
            setBufferOverrideRequest(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader sky="lagon">
            <AlertDialogIcon tone="warning">
              <AlertTriangle />
            </AlertDialogIcon>
            <AlertDialogTitle>{t("bufferConflictTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("bufferConflictDescription", {
                identifiers: bufferOverrideRequest
                  ? getCandidateIdentifiers(
                      bufferOverrideRequest.conflict,
                      bufferOverrideRequest.failedUnitIds,
                    )
                  : "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
              {t("bufferConflictCancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button size="xl" />}
              onClick={() => {
                const request = bufferOverrideRequest;
                setBufferOverrideRequest(null);
                if (!request) {
                  return;
                }
                void handleReassign(request.conflict, {
                  overrideTurnoverBuffer: true,
                  toUnitId: request.toUnitId,
                });
              }}
            >
              {t("bufferConflictConfirm")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
