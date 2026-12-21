"use client";

import { useEffect } from "react";

import { useQueryClient } from "@tanstack/react-query";

import type { Reservation as CalendarReservation } from "@/app/(dashboard)/dashboard/reservations/calendar/types";
import { reservationCalendarQueries } from "@/lib/queries/reservation-calendar.queries";

const DAY = 86_400_000;
// Never stale: a demo cache has no server to read again.
const NEVER_STALE = 8.64e15;

/**
 * The home's week reads the reservations calendar's own query chunks once the owner points at
 * another day. A demo scene holds those reservations already: they fill the chunks two months
 * before its day and a year after, so the week shows them instead of asking the server, which
 * would answer with a signed-in visitor's own store. The demo's query client keeps them
 * (`gcTime: Infinity`).
 */
export const useDemoCalendarCache = (calendar: CalendarReservation[], anchor: Date) => {
  const client = useQueryClient();
  const anchorTime = anchor.getTime();
  useEffect(() => {
    for (const { queryKey } of reservationCalendarQueries.forWindow(
      new Date(anchorTime - 63 * DAY),
      63 + 366,
    )) {
      client.setQueryData(queryKey, { items: calendar }, { updatedAt: NEVER_STALE });
    }
  }, [client, calendar, anchorTime]);
};
