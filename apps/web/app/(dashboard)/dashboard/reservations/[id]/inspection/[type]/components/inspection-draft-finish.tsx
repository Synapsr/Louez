"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Button, Card, CardContent, toastManager } from "@louez/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import { invalidateReservationDetail } from "@/lib/orpc/invalidation";

import { completeInspection, signInspection } from "../../actions";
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
  const [signature, setSignature] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const finish = async () => {
    if (requireSignature && !signature) return;
    setIsPending(true);
    try {
      const completed = await completeInspection(inspectionId, {
        notes,
        hasDamage,
        damageDescription,
        estimatedDamageCost: null,
      });
      if (completed.error) throw new Error(completed.error);
      if (requireSignature && signature) {
        const signed = await signInspection(inspectionId, { customerSignature: signature });
        if (signed.error) throw new Error(signed.error);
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

  return (
    <Card className="border-amber-200 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/20">
      <CardContent className="space-y-4 p-4">
        <div className="flex items-start gap-3">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-medium">{t("draft.title")}</p>
            <p className="text-sm text-muted-foreground">{t("draft.description")}</p>
          </div>
        </div>
        {requireSignature && (
          <div className="space-y-2">
            <p className="font-medium">{t("wizard.signatureTitle")}</p>
            <p className="text-sm text-muted-foreground">{t("wizard.signatureDescription")}</p>
            <SignaturePad value={signature} onChange={setSignature} signerName={customerName} />
          </div>
        )}
        <Button
          className="w-full sm:w-auto"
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
