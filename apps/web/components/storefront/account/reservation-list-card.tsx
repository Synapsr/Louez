"use client";

import { AlertCircleIcon, ChevronRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertTitle } from "@louez/ui";
import { cn } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { ReservationStatusBadge } from "@/components/storefront/account/reservation-status-badge";
import {
  isClosedReservationStatus,
  type ReservationStatus,
} from "@/components/storefront/account/reservation-status.constants";
import { Price } from "@/components/storefront/ui/price";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import type { ReservationRequiredAction } from "@/lib/reservations/util.reservation-actions";

export interface ReservationListItem {
  id: string;
  number: string;
  status: ReservationStatus;
  /** Already formatted in the store timezone. */
  periodLabel: string;
  itemCount: number;
  products: { name: string; imageUrl: string | null }[];
  totalAmount: number;
  requiredAction: ReservationRequiredAction | null;
}

interface ReservationListCardProps {
  reservation: ReservationListItem;
  prefetch?: boolean;
  onOpenReservation?: (id: string) => void;
}

/**
 * One row of the account list, built on the product card's language: the same
 * resting `shadow-card`, the same inset image, and the same answer to the
 * pointer — the hairline darkens and the photo zooms, nothing lifts. Title,
 * then one muted line of number, period and count; the whole card is the link.
 */
export const ReservationListCard = ({
  reservation,
  prefetch,
  onOpenReservation,
}: ReservationListCardProps) => {
  const t = useTranslations("storefront.account");
  const closed = isClosedReservationStatus(reservation.status);
  const title = reservation.products.map((product) => product.name).join(", ");

  return (
    <StorefrontLink
      href={`/account/reservations/${reservation.id}`}
      prefetch={prefetch}
      data-demo-reservation={reservation.id}
      onClick={
        onOpenReservation
          ? (event) => {
              event.preventDefault();
              onOpenReservation(reservation.id);
            }
          : undefined
      }
      className={cn(
        "group relative flex flex-col",
        "corner-xl p-xs",
        "bg-card shadow-card outline-none",
        "transition-shadow duration-150 hover:ring-1 hover:ring-foreground/12",
        "focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      <div className="flex items-center gap-l sm:gap-xl">
        {/* Inset image, its radius concentric with the card's (16px − 4px of
            padding). Kept even without a photo, so every row lines up. */}
        {/* A past rental fades its photo only: the text keeps its contrast. */}
        <div
          className={cn(
            "relative aspect-4/3 w-20 shrink-0 overflow-hidden",
            "corner-l",
            "bg-muted shadow-hairline",
            "sm:w-24",
            closed && "opacity-60",
          )}
        >
          <ProductImage
            src={reservation.products[0]?.imageUrl ?? undefined}
            alt=""
            sizes="96px"
            inset={false}
            containerClassName="absolute inset-0 rounded-none"
            className="motion-safe:transition-[opacity,scale] motion-safe:duration-400 motion-safe:ease-out motion-safe:group-hover:scale-[1.04]"
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-xs py-xs">
          <div className="flex items-center gap-m">
            <h3 className="truncate font-medium">{title}</h3>
            <ReservationStatusBadge status={reservation.status} className="shrink-0" />
          </div>
          <p className="truncate text-body-m text-muted-foreground">
            <span className="tabular-nums">#{reservation.number}</span>
            <span aria-hidden> · </span>
            {reservation.periodLabel}
            <span aria-hidden> · </span>
            {t("itemCount", { count: reservation.itemCount })}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-xs pe-m sm:gap-m sm:pe-l">
          <Price amount={reservation.totalAmount} size="md" />
          <ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />
        </div>
      </div>

      {reservation.requiredAction ? (
        // A standing note on a list row, not a live announcement: no `alert` role.
        <Alert variant="warning" role={undefined} className="mt-xs">
          <AlertCircleIcon />
          <AlertTitle>{t(`actionRequired.${reservation.requiredAction}`)}</AlertTitle>
        </Alert>
      ) : null}
    </StorefrontLink>
  );
};
