"use client";

import { useId, type ComponentProps } from "react";

import Link from "next/link";

import { Eye, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@louez/ui";

import { useStoreHasPermission } from "@/contexts/store-context";

export type CustomerLinkProps = Pick<ComponentProps<typeof Link>, "href" | "prefetch" | "onClick">;

interface CustomerRowMenuProps {
  customerId: string;
  reservationCount: number;
  linkProps: CustomerLinkProps;
  readOnly: boolean;
  onDelete: () => void;
  triggerClassName?: string;
}

/**
 * "…" of a customer in the list, on the desktop row and the phone card alike.
 * A customer with reservations cannot be deleted: the item stays, greyed, with
 * the reason right under it. A member who may not delete is not offered it.
 */
export const CustomerRowMenu = ({
  customerId,
  reservationCount,
  linkProps,
  readOnly,
  onDelete,
  triggerClassName,
}: CustomerRowMenuProps) => {
  const t = useTranslations("dashboard.customers");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const reasonId = useId();
  const hasReservations = reservationCount > 0;
  const canDelete = useStoreHasPermission("delete");

  return (
    <DropdownMenu modal={!readOnly}>
      <DropdownMenuTrigger
        disabled={readOnly}
        aria-label={tCommon("actions")}
        render={<Button variant="ghost" size="icon" className={triggerClassName} />}
      >
        <MoreHorizontal className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" finalFocus={readOnly ? false : undefined}>
        <DropdownMenuItem render={<Link {...linkProps} />}>
          <Eye className="mr-m h-4 w-4" />
          {t("viewDetails")}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={readOnly}
          render={readOnly ? undefined : <Link href={`/dashboard/customers/${customerId}/edit`} />}
        >
          <Pencil className="mr-m h-4 w-4" />
          {tCommon("edit")}
        </DropdownMenuItem>
        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={onDelete}
              disabled={readOnly || hasReservations}
              aria-describedby={hasReservations ? reasonId : undefined}
            >
              <Trash2 className="mr-m h-4 w-4" />
              {tCommon("delete")}
            </DropdownMenuItem>
            {hasReservations && (
              <p
                id={reasonId}
                className="text-muted-foreground max-w-60 px-m pb-s text-body-s text-pretty"
              >
                {tErrors("customerHasReservations")}
              </p>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
