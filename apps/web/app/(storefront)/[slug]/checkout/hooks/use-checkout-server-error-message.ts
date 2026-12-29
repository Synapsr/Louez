"use client";

import { useTranslations } from "next-intl";

import { useDurationLabel } from "@/hooks/use-duration-label";
import { withDurationLabel } from "@/lib/utils/util.duration-label";

import type { CheckoutSubmitError } from "../checkout.types";

/** The checkout alert's text for a refused submission, a store rule's duration in words. */
export const useCheckoutServerErrorMessage = (
  serverError: CheckoutSubmitError | null,
): string | null => {
  const t = useTranslations("storefront.checkout");
  const tErrors = useTranslations("errors");
  const durationLabel = useDurationLabel();

  if (!serverError) return null;
  if (serverError.message.startsWith("errors.")) {
    return tErrors(
      serverError.message.slice("errors.".length),
      withDurationLabel(serverError.params, durationLabel),
    );
  }
  if (serverError.message === "emptyCart") return t("emptyCart");
  if (serverError.message === "lineNeedsUpdate") return t("lineNeedsUpdate");
  return tErrors("generic");
};
