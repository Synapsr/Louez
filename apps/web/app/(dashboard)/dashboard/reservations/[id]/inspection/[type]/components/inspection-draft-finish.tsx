"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Button, Card, CardContent, toastManager } from "@louez/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import { invalidateReservationDetail } from "@/lib/orpc/invalidation";

import { completeInspection } from "../../actions";

interface InspectionDraftFinishProps {
  inspectionId: string;
  reservationId: string;
  notes: string | null;
  /** Damage the draft records, on itself or on one of its items. */
  hasDamage: boolean;
  damageDescription: string | null;
}

/**
 * An inspection started and never finished counts for nothing, a store that
 * requires inspections included: the team finishes it here, as it stands.
 */
export const InspectionDraftFinish = ({
  inspectionId,
  reservationId,
  notes,
  hasDamage,
  damageDescription,
}: InspectionDraftFinishProps) => {
  const t = useTranslations("dashboard.settings.inspection");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isPending, setIsPending] = useState(false);

  const finish = async () => {
    setIsPending(true);
    try {
      const result = await completeInspection(inspectionId, {
        notes,
        hasDamage,
        damageDescription,
        estimatedDamageCost: null,
      });
      if (result.error) throw new Error(result.error);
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
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-medium">{t("draft.title")}</p>
            <p className="text-sm text-muted-foreground">{t("draft.description")}</p>
          </div>
        </div>
        <Button className="shrink-0" isPending={isPending} onClick={() => void finish()}>
          {t("draft.finish")}
        </Button>
      </CardContent>
    </Card>
  );
};
