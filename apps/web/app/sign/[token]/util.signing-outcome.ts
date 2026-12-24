import { SigningRefusal } from "@/lib/queries/signing.queries";

/** Where the page goes after the customer pressed sign. */
export type SigningOutcome = "signed" | "closed" | "stale" | "unavailable" | "failed";

/** The page's answer to a signature that failed. */
export const outcomeOf = (error: unknown): SigningOutcome => {
  if (!(error instanceof SigningRefusal)) return "failed";
  const { code, status } = error;
  return code === "DOCUMENT_STALE"
    ? "stale"
    : code === "DOCUMENT_UNAVAILABLE"
      ? "unavailable"
      : code === "CONTRACT_ALREADY_SIGNED" ||
          (code === "INSPECTION_NOT_SIGNABLE" && status === 409) ||
          code === "SIGNING_LINK_CLOSED" ||
          code === "SIGNING_LINK_NOT_FOUND" ||
          code === "CONTRACT_NOT_SIGNABLE"
        ? "closed"
        : "failed";
};
