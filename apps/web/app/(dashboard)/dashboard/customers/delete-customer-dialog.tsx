"use client";

import { useRouter } from "next/navigation";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Trash2Icon } from "lucide-react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogPopup,
  AlertDialogTitle,
  Button,
  toastManager,
} from "@louez/ui";

import { apiErrorText } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { customersMutations } from "@/lib/queries/customers.queries";

interface DeleteCustomerDialogProps {
  customer: { id: string; displayName: string; reservationCount: number };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where to go next; without it the page shown is read again. */
  onDeleted?: () => void;
}

/**
 * Shared by the list's "…" menu and the record's menu. Stays open until the
 * server answers; a customer with reservations cannot be deleted, so the
 * dialog says why instead of offering the button.
 */
export const DeleteCustomerDialog = ({
  customer,
  open,
  onOpenChange,
  onDeleted,
}: DeleteCustomerDialogProps) => {
  const t = useTranslations("dashboard.customers");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const queryClient = useQueryClient();
  const router = useRouter();
  const { mutate, isPending } = useMutation(customersMutations.delete());
  const hasReservations = customer.reservationCount > 0;

  const handleDelete = () => {
    mutate(
      { customerId: customer.id },
      {
        onSuccess: async () => {
          await queryClient.invalidateQueries({ queryKey: orpc.dashboard.customers.list.key() });
          toastManager.add({ title: t("customerDeleted"), type: "success" });
          onOpenChange(false);
          if (onDeleted) onDeleted();
          else router.refresh();
        },
        onError: (error) =>
          toastManager.add({
            title: apiErrorText(error, tErrors, "deleteCustomerError"),
            type: "error",
          }),
      },
    );
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => (next || !isPending) && onOpenChange(next)}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogIcon tone="destructive">
            <Trash2Icon />
          </AlertDialogIcon>
          <AlertDialogTitle>
            {t("deleteConfirm.titleWithName", { name: customer.displayName })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {hasReservations ? tErrors("customerHasReservations") : t("deleteConfirm.description")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter variant="stacked">
          <AlertDialogClose render={<Button variant="ghost" size="lg" />} disabled={isPending}>
            {tCommon("cancel")}
          </AlertDialogClose>
          <Button
            variant="destructive"
            size="xl"
            isPending={isPending}
            pendingContent={tCommon("loading")}
            disabled={hasReservations}
            onClick={handleDelete}
          >
            {tCommon("delete")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
};
