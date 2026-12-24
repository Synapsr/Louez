"use client";

import { useMutation } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  toastManager,
} from "@louez/ui";

import type { InspectionType } from "@louez/types";

import { inspectionsMutations } from "@/lib/queries/inspections.queries";

interface InspectionReopenProps {
  reservationId: string;
  type: InspectionType;
  /** Signed: the customer signs the corrected report again, as its next version. */
  signed: boolean;
}

/** Opens a finished inspection again as a draft, to correct it; a signed one asks first. */
export const InspectionReopen = ({ reservationId, type, signed }: InspectionReopenProps) => {
  const t = useTranslations("dashboard.settings.inspection");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const reopen = useMutation({
    ...inspectionsMutations.reopen(),
    onSuccess: () => {
      setConfirming(false);
      router.refresh();
    },
    onError: () => toastManager.add({ type: "error", title: t("wizard.inspectionError") }),
  });

  return (
    <>
      <Button
        variant="outline"
        className="shrink-0"
        isPending={!confirming && reopen.isPending}
        onClick={() =>
          signed ? setConfirming(true) : reopen.mutate({ id: reservationId, inspectionType: type })
        }
      >
        <Pencil data-slot="icon" />
        {t("card.edit")}
      </Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("card.editSigned.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("card.editSigned.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button type="button" variant="ghost" size="lg" />}>
              {tCommon("cancel")}
            </AlertDialogClose>
            <Button
              type="button"
              size="xl"
              isPending={reopen.isPending}
              onClick={() => reopen.mutate({ id: reservationId, inspectionType: type })}
            >
              {t("card.edit")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
