"use client";

import { useRouter } from "next/navigation";

import { Button, Card, CardContent, toastManager } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import { invalidateReservationDetail } from "@/lib/orpc/invalidation";
import { inspectionsMutations } from "@/lib/queries/inspections.queries";

interface InspectionDraftFinishProps {
  inspectionId: string;
  reservationId: string;
  notes: string | null;
  /** Damage the draft records, on itself or on one of its items. */
  hasDamage: boolean;
  damageDescription: string | null;
  /** Once the inspection is completed. */
  onCompleted?: () => void;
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
  onCompleted,
}: InspectionDraftFinishProps) => {
  const t = useTranslations("dashboard.settings.inspection");
  const router = useRouter();
  const queryClient = useQueryClient();
  const complete = useMutation(inspectionsMutations.complete());

  const finish = async () => {
    try {
      await complete.mutateAsync({
        inspectionId,
        notes,
        hasDamage,
        damageDescription,
        estimatedDamageCost: null,
      });
      toastManager.add({ title: t("wizard.inspectionComplete"), type: "success" });
      await invalidateReservationDetail(queryClient, reservationId);
      router.refresh();
      onCompleted?.();
    } catch {
      toastManager.add({ title: t("wizard.inspectionError"), type: "error" });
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
        <Button className="w-full" isPending={complete.isPending} onClick={() => void finish()}>
          {t("draft.finish")}
        </Button>
      </CardContent>
    </Card>
  );
};
