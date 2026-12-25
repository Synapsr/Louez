import type { TulipPublicMode } from "@louez/types";

/** A catalog line of a manual reservation, as its insurance is chosen. */
export interface TulipLineInsuranceRequest {
  /** The product is mapped to a Tulip product. */
  insurable: boolean;
  /** Chosen on the line in the form; absent from a client that chooses for the whole reservation. */
  requested?: boolean;
}

export type TulipLineInsuranceDecision =
  | { error: "errors.tulipProductNotMapped" }
  | {
      error?: undefined;
      /** Per line, in order: written to `reservation_items.tulip_insured`; null leaves it unrecorded. */
      flags: Array<boolean | null>;
      /** The reservation's opt-in: some line is insured (required mode: always). */
      optIn: boolean;
    };

/**
 * Which lines of a manual reservation the Tulip contract covers. Required
 * mode insures every insurable line, whatever was asked; optional mode
 * follows each line's choice, and refuses a product that is not mapped to
 * Tulip. A client that sends no line choice asks for the whole reservation
 * (`reservationOptIn`), as before. Without Tulip, nothing is recorded.
 */
export function resolveManualLineInsurance(params: {
  mode: TulipPublicMode;
  lines: readonly TulipLineInsuranceRequest[];
  /** The reservation-level choice, for a client that sends no line choice. */
  reservationOptIn: boolean;
}): TulipLineInsuranceDecision {
  const { mode, lines } = params;
  if (mode === "no_public") {
    return { flags: lines.map(() => null), optIn: false };
  }
  if (mode === "required") {
    return { flags: lines.map((line) => line.insurable), optIn: true };
  }

  const choosesByLine = lines.some((line) => typeof line.requested === "boolean");
  if (!choosesByLine) {
    return {
      flags: lines.map((line) => line.insurable && params.reservationOptIn),
      optIn: params.reservationOptIn,
    };
  }

  if (lines.some((line) => line.requested === true && !line.insurable)) {
    return { error: "errors.tulipProductNotMapped" };
  }
  const flags = lines.map((line) => line.insurable && line.requested === true);
  return { flags, optIn: flags.some(Boolean) };
}

/** A product line of an edit, as its insurance is chosen. */
export interface TulipEditLineInsuranceRequest extends TulipLineInsuranceRequest {
  /** What the stored line says (`reservation_items.tulip_insured`); absent for a new line. */
  stored?: boolean | null;
}

export type TulipEditLineInsurance =
  | { error: "errors.tulipProductNotMapped" }
  | {
      error?: undefined;
      /** Per line, in order: whether the contract's quote counts it. */
      quoted: boolean[];
      /** Per line, in order: what to write to `tulip_insured`; undefined leaves the row's value. */
      flags: Array<boolean | null | undefined>;
      /** The reservation's opt-in the lines ask for; undefined when no line chose (the form's own flag then). */
      optIn: boolean | undefined;
    };

/**
 * Which product lines of an edited reservation the Tulip contract covers.
 * An edit form chooses line by line (`requested` on some line): the same
 * rules as a creation (`resolveManualLineInsurance`), written on each line.
 * A line the form leaves without a choice because its product is no longer
 * mapped to Tulip keeps what it holds: nothing is written on it, and an
 * insured one keeps the reservation insured — an insurance is never dropped
 * because a mapping changed. A client that sends no line choice changes no
 * line: a line left out at creation (`stored: false`) stays out of the
 * quote, the others are counted, and nothing is written.
 */
export function resolveEditLineInsurance(params: {
  mode: TulipPublicMode;
  lines: readonly TulipEditLineInsuranceRequest[];
  /** The reservation-level choice the client sent. */
  reservationOptIn: boolean;
  /** The reservation's stored opt-in, which a line saved before the per-line choice follows. */
  storedReservationOptIn?: boolean | null;
}): TulipEditLineInsurance {
  const { lines } = params;
  const choosesByLine = lines.some((line) => typeof line.requested === "boolean");
  if (!choosesByLine) {
    return {
      quoted: lines.map((line) => line.stored !== false),
      flags: lines.map(() => undefined),
      optIn: undefined,
    };
  }
  // A product no longer mapped, left without a choice: kept as it is.
  const keeps = (line: TulipEditLineInsuranceRequest) =>
    !line.insurable && line.requested === undefined;
  const chosenLines = lines.filter((line) => !keeps(line));
  const decision = resolveManualLineInsurance({ ...params, lines: chosenLines });
  if (decision.error) return decision;

  let chosenIndex = 0;
  const flags: Array<boolean | null | undefined> = [];
  const quoted: boolean[] = [];
  let keptInsured = false;
  for (const line of lines) {
    if (keeps(line)) {
      flags.push(undefined);
      // Tulip cannot quote a product it does not know.
      quoted.push(false);
      keptInsured ||=
        params.mode !== "no_public" &&
        line.stored !== undefined &&
        isStoredLineInsured(line.stored, params.storedReservationOptIn);
      continue;
    }
    const flag = decision.flags[chosenIndex++] ?? null;
    flags.push(flag);
    quoted.push(flag === true);
  }
  return { quoted, flags, optIn: decision.optIn || keptInsured };
}

/**
 * Whether a stored line is insured now: its own choice, or, for a line saved
 * before the choice was recorded (null), the reservation's.
 */
export const isStoredLineInsured = (
  stored: boolean | null | undefined,
  reservationOptIn: boolean | null | undefined,
) => stored ?? reservationOptIn === true;

/**
 * Whether an edit form asks another insurance than the reservation's, as
 * `updateReservation` tells it: the opt-in, or the choice of a line it can
 * make. A store that requires it insures every insurable line, whatever the
 * form shows. The insurer's price is no part of it: another premium for the
 * same lines changes nothing.
 */
export const isInsuranceEdited = ({
  mode,
  optIn,
  storedOptIn,
  lines,
}: {
  mode: TulipPublicMode;
  /** What the form asks for the reservation. */
  optIn: boolean;
  storedOptIn: boolean | null;
  /** The stored product lines, and what the form chose for each. */
  lines: ReadonlyArray<{
    insurable: boolean;
    insured: boolean;
    stored: boolean | null | undefined;
  }>;
}): boolean => {
  const isRequired = mode === "required";
  return (
    (isRequired || optIn) !== (storedOptIn === true) ||
    (mode !== "no_public" &&
      lines.some(
        ({ insurable, insured, stored }) =>
          insurable && (isRequired || insured) !== isStoredLineInsured(stored, storedOptIn),
      ))
  );
};
