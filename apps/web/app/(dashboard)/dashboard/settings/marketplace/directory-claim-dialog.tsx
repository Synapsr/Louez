"use client";

import { useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";

import type { DistanceUnit } from "@louez/types";
import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  toastManager,
} from "@louez/ui";
import { LinkIcon, MapPinIcon } from "@louez/ui/icons";
import { LinkFillIcon, LocationFillIcon } from "@louez/ui/icons/fill";

import { useFormatDistance } from "@/hooks/use-format-distance";
import type { MarketplaceMatchCandidate } from "@/lib/marketplace-match";
import { apiErrorText } from "@/lib/orpc/errors";
import { marketplaceMutations } from "@/lib/queries/marketplace.queries";

interface DirectoryClaimDialogProps {
  candidates: MarketplaceMatchCandidate[];
  /** Directory listing the owner already confirmed as theirs, if any. */
  claimedBusinessId: string | null;
  /** The unit the store counts its distances in. */
  distanceUnit: DistanceUnit;
}

/**
 * Page-header trigger for the directory claim: a quiet button while the
 * owner has not looked at the candidates, a "linked" one once they have. The
 * candidates and the linked listing live in the dialog so the channel list
 * below stays about channels.
 */
export const DirectoryClaimDialog = ({
  candidates,
  claimedBusinessId,
  distanceUnit,
}: DirectoryClaimDialogProps) => {
  const t = useTranslations("dashboard.settings.salesChannels.claim");
  const format = useFormatter();
  const { formatMeasuredKm } = useFormatDistance(distanceUnit);
  const router = useRouter();
  const tErrors = useTranslations("errors");
  const confirmClaim = useMutation(marketplaceMutations.confirmClaim());
  const dismissClaim = useMutation(marketplaceMutations.dismissClaim());
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const linkedCandidate =
    candidates.find((candidate) => candidate.businessId === claimedBusinessId) ?? null;
  const isLinked = claimedBusinessId !== null;

  if (!isLinked && (dismissed || candidates.length === 0)) {
    return null;
  }

  const notifyError = (error: unknown) =>
    toastManager.add({ title: apiErrorText(error, tErrors), type: "error" });

  const handleConfirm = (candidate: MarketplaceMatchCandidate) => {
    startTransition(async () => {
      try {
        await confirmClaim.mutateAsync({ businessId: candidate.businessId });
      } catch (error) {
        notifyError(error);
        return;
      }

      toastManager.add({ title: t("confirmedToast"), type: "success" });
      setOpen(false);
      startTransition(() => router.refresh());
    });
  };

  const handleDismiss = (unlink: boolean) => {
    startTransition(async () => {
      try {
        await dismissClaim.mutateAsync({});
      } catch (error) {
        notifyError(error);
        return;
      }

      toastManager.add({ title: t(unlink ? "unlinkedToast" : "dismissedToast"), type: "success" });
      setOpen(false);
      if (!unlink) setDismissed(true);
      startTransition(() => router.refresh());
    });
  };

  const formatDistance = (distanceM: number | null) => {
    if (distanceM === null) return null;
    // Listings are around the corner: a store in kilometres reads metres first.
    return distanceUnit === "km" && distanceM < 1000
      ? format.number(distanceM, { style: "unit", unit: "meter", maximumFractionDigits: 0 })
      : formatMeasuredKm(distanceM / 1000);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {isLinked ? <LinkIcon className="size-4" /> : <MapPinIcon className="size-4" />}
        {t(isLinked ? "linkedAction" : "openAction")}
      </Button>

      <DialogPopup className="sm:max-w-xl">
        <DialogHeader
          sky="lagon"
          layout="hero"
          heroKey={isLinked ? <LinkFillIcon /> : <LocationFillIcon />}
        >
          <DialogTitle>{t(isLinked ? "linkedTitle" : "title")}</DialogTitle>
          <DialogDescription>{t(isLinked ? "linkedDescription" : "description")}</DialogDescription>
        </DialogHeader>

        <DialogPanel>
          {isLinked ? (
            <div className="corner-m edge-s p-l">
              <p className="truncate text-body-m font-medium">
                {linkedCandidate?.name ?? t("linkedFallback")}
              </p>
              <code className="text-muted-foreground block truncate text-body-s">
                {linkedCandidate?.slug ?? claimedBusinessId}
              </code>
              <p className="text-muted-foreground mt-xs text-body-s">{t("mergeHint")}</p>
            </div>
          ) : (
            <ul className="divide-y corner-m edge-s">
              {candidates.map((candidate) => {
                const distanceLabel = formatDistance(candidate.distanceM);

                return (
                  <li
                    key={candidate.businessId}
                    className="flex flex-col gap-l p-l sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-xs">
                      <p className="truncate text-body-m font-medium">{candidate.name}</p>
                      {candidate.address !== "" && (
                        <p className="text-muted-foreground text-body-m">{candidate.address}</p>
                      )}
                      {distanceLabel !== null && (
                        <p className="text-muted-foreground text-body-s">{distanceLabel}</p>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 self-start sm:self-auto"
                      disabled={isPending}
                      onClick={() => handleConfirm(candidate)}
                    >
                      {t("confirmAction")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </DialogPanel>

        <DialogFooter>
          <Button variant="ghost" disabled={isPending} onClick={() => handleDismiss(isLinked)}>
            {t(isLinked ? "unlinkAction" : "noneAction")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
