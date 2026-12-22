"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { MoreHorizontal, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@louez/ui";

import { useStoreHasPermission } from "@/contexts/store-context";

import { DeleteCustomerDialog } from "../delete-customer-dialog";

interface CustomerMoreActionsProps {
  customer: { id: string; displayName: string; reservationCount: number };
  readOnly?: boolean;
  className?: string;
}

/** The record's "⋯" menu: deleting, refused with its reason while reservations remain. */
export const CustomerMoreActions = ({
  customer,
  readOnly = false,
  className,
}: CustomerMoreActionsProps) => {
  const t = useTranslations("dashboard.customers");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const hasReservations = customer.reservationCount > 0;
  // The menu holds the deletion only.
  const canDelete = useStoreHasPermission("delete");

  if (!canDelete) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={readOnly}
          aria-label={t("detail.moreActions")}
          render={<Button variant="outline" size="icon" className={className} />}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("detail.moreActions")}</DropdownMenuLabel>
            <DropdownMenuItem
              variant="destructive"
              disabled={hasReservations}
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="size-4" />
              {tCommon("delete")}
            </DropdownMenuItem>
            {hasReservations && (
              <p className="text-muted-foreground px-m pt-xxs pb-s text-body-s">
                {tErrors("customerHasReservations")}
              </p>
            )}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {!readOnly && (
        <DeleteCustomerDialog
          customer={customer}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          onDeleted={() => router.push("/dashboard/customers")}
        />
      )}
    </>
  );
};
