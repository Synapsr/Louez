import type { ReactNode } from "react";

import { Badge } from "@louez/ui";

import {
  ReservationListCard,
  type ReservationListItem,
} from "@/components/storefront/account/reservation-list-card";
import { SectionHeader } from "@/components/storefront/ui/section-header";

interface ReservationListSectionProps {
  title: ReactNode;
  reservations: ReservationListItem[];
  prefetch?: boolean;
  onOpenReservation?: (id: string) => void;
}

/** A titled stack of reservation cards; renders nothing when empty. */
export const ReservationListSection = ({
  title,
  reservations,
  prefetch,
  onOpenReservation,
}: ReservationListSectionProps) => {
  if (reservations.length === 0) return null;

  return (
    <section className="flex flex-col gap-l">
      <SectionHeader
        title={
          <span className="flex items-center gap-m">
            {title}
            <Badge variant="tertiary" className="tabular-nums">
              {reservations.length}
            </Badge>
          </span>
        }
        size="subtitle"
        className="mb-zero sm:mb-zero"
      />
      <ul className="flex flex-col gap-m sm:gap-l">
        {reservations.map((reservation) => (
          <li key={reservation.id}>
            <ReservationListCard
              reservation={reservation}
              prefetch={prefetch}
              onOpenReservation={onOpenReservation}
            />
          </li>
        ))}
      </ul>
    </section>
  );
};
