"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { PreviewLateFeeInput } from "@louez/api/contracts/late-fees";

import { reservationsQueries } from "@/lib/queries/reservations.queries";

import { LATE_FEE_BY_RULE, returnLateFee, type LateFeeChoice } from "./util.return-late-fee";

/** A reservation's late fees, as far as returning it goes. */
export interface ReturnLateFeeSource {
  reservationId: string;
  endDate: Date;
  /** The reservation keeps a late fee rule (`reservation.lateFee`). */
  hasRule: boolean;
}

interface UseReturnLateFeeInput extends ReturnLateFeeSource {
  /** What comes back, in part; everything still out when left out. */
  lines?: NonNullable<PreviewLateFeeInput["lines"]>;
}

/**
 * The late fee of the return a dialog fills in. Mount it with the dialog's
 * content: the amount is read once per opening, and again only when what comes
 * back changes, so what is on screen is what the return records. The store's
 * amount goes with the selection it was typed for; a fee it cancelled stays so.
 */
export const useReturnLateFee = ({
  reservationId,
  endDate,
  hasRule,
  lines,
}: UseReturnLateFeeInput) => {
  // On time when the dialog opens: nothing to read, and nothing charged.
  const [late] = useState(() => endDate.getTime() < Date.now());
  const selection = JSON.stringify(lines ?? null);
  const [chosen, setChosen] = useState<{ selection: string; choice: LateFeeChoice }>({
    selection,
    choice: LATE_FEE_BY_RULE,
  });
  const reads = hasRule && late && (lines === undefined || lines.some((line) => line.quantity > 0));
  const query = useQuery({
    ...reservationsQueries.lateFeePreview({ id: reservationId, lines }),
    enabled: reads,
    placeholderData: keepPreviousData,
    // One reading per opening and selection, never a newer one under the store's eyes.
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const choice =
    chosen.selection === selection || chosen.choice.kind === "waived"
      ? chosen.choice
      : LATE_FEE_BY_RULE;
  const preview = reads ? (query.data ?? null) : null;
  const fee = returnLateFee(preview, choice);
  const reading = reads && query.isFetching;
  const failed = reads && query.isError && !query.isFetching;

  return {
    fee,
    choice,
    rule: preview?.ruleSnapshot ?? null,
    choose: (next: LateFeeChoice) => setChosen({ selection, choice: next }),
    reading,
    failed,
    retry: () => void query.refetch(),
    /** What the return sends; nothing for a reservation without a rule. */
    request: hasRule ? fee.request : undefined,
    canConfirm: !reading && !failed && fee.canConfirm,
  };
};

export type ReturnLateFeeField = ReturnType<typeof useReturnLateFee>;
