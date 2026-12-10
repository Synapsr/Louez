import type { orpcClient } from "@/lib/orpc/client";

/** A page of the archive, as `reservations.list` answers it. */
export type ReservationArchivePage = Awaited<
  ReturnType<typeof orpcClient.dashboard.reservations.list>
>;

/** One archived reservation of a page. */
export type ArchivedReservation = ReservationArchivePage["items"][number];
