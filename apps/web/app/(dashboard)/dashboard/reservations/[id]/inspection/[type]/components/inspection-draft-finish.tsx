"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Button, Card, CardContent, toastManager } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import { invalidateReservationDetail } from "@/lib/orpc/invalidation";
import { inspectionsMutations } from "@/lib/queries/inspections.queries";

import { SignaturePad } from "./signature-pad";

interface InspectionDraftFinishProps {
  inspectionId: string;
  reservationId: string;
  notes: string | null;
  /** Damage the draft records, on itself or on one of its items. */
  hasDamage: boolean;
  damageDescription: string | null;
  /** The store requires the customer's signature on an inspection, as the wizard asks it. */
  requireSignature: boolean;
  customerName: string;
}

/**
 * An inspection started and never finished counts for nothing, a store that
 * requires inspections included: the team finishes it here, as it stands,
 * with the customer's signature when the store requires one.
 */
export const InspectionDraftFinish = ({
  inspectionId,
  reservationId,
  notes,
  hasDamage,
  damageDescription,
  requireSignature,
  customerName,
}: InspectionDraftFinishProps) => {
  const t = useTranslations("dashboard.settings.inspection");
  const router = useRouter();
  const queryClient = useQueryClient();
  const complete = useMutation(inspectionsMutations.complete());
  const sign = useMutation(inspectionsMutations.sign());
  const [signature, setSignature] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const finish = async () => {
    if (requireSignature && !signature) return;
    setIsPending(true);
    try {
      await complete.mutateAsync({
        inspectionId,
        notes,
        hasDamage,
        damageDescription,
        estimatedDamageCost: null,
      });
      if (requireSignature && signature) {
        await sign.mutateAsync({ inspectionId, customerSignature: signature });
      }
      toastManager.add({ title: t("wizard.inspectionComplete"), type: "success" });
      await invalidateReservationDetail(queryClient, reservationId);
      router.refresh();
    } catch {
      toastManager.add({ title: t("wizard.inspectionError"), type: "error" });
    } finally {
      setIsPending(false);
    }
  };

  // A plain card like its neighbours: the amber tile says « still to do »,
  // the wording carries the rest (no orange wash).
  return (
    <Card>
      <CardContent className="space-y-xl p-xl">
        <div className="flex items-center gap-l">
          <IconTile size="lg" tone="warning">
            <Clock aria-hidden />
          </IconTile>
          <div className="min-w-0">
            <p className="text-body-l font-medium">{t("draft.title")}</p>
            <p className="text-body-m text-muted-foreground">{t("draft.description")}</p>
          </div>
        </div>
        {requireSignature && (
          <div className="space-y-m">
            <div>
              <p className="text-body-m font-medium">{t("wizard.signatureTitle")}</p>
              <p className="text-body-s text-muted-foreground">
                {t("wizard.signatureDescription")}
              </p>
            </div>
            <SignaturePad value={signature} onChange={setSignature} signerName={customerName} />
          </div>
        )}
        <Button
          className="w-full"
          disabled={requireSignature && !signature}
          isPending={isPending}
          onClick={() => void finish()}
        >
          {t("draft.finish")}
        </Button>
      </CardContent>
    </Card>
  );
};
