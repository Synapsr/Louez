"use client";

import { useCallback } from "react";

import { useRouter } from "next/navigation";

import { useQueryClient } from "@tanstack/react-query";

import { useStoreTimezone } from "@/contexts/store-context";
import { reservationCalendarQueries } from "@/lib/queries/reservation-calendar.queries";

export const useReservationsCalendarPrefetch = () => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const timezone = useStoreTimezone();

  return useCallback(
    (href: string) => {
      router.prefetch(href);

      for (const query of reservationCalendarQueries.initial(timezone)) {
        void queryClient.prefetchQuery(query);
      }
    },
    [queryClient, router, timezone],
  );
};
