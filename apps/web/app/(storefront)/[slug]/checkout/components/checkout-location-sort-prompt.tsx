"use client";

import { Ban, Crosshair } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, Spinner } from "@louez/ui";

import type { MyLocationPermission } from "@/hooks/use-my-location";

interface CheckoutLocationSortPromptProps {
  permission: MyLocationPermission;
  isLocating: boolean;
  /** True once we have a position — the distances on the rows say the rest. */
  isLocated: boolean;
  onLocate: () => void;
}

/**
 * Offers to sort the pickup locations by distance, and explains itself when the
 * browser will not let us ask.
 */
export const CheckoutLocationSortPrompt = ({
  permission,
  isLocating,
  isLocated,
  onLocate,
}: CheckoutLocationSortPromptProps) => {
  const t = useTranslations("storefront.checkout");

  // Once the distances are on the rows they say it better than a banner would.
  if (isLocated) return null;

  // Blocked is a dead end: the browser will not re-open the prompt for a script,
  // so point at the only thing that can lift it instead of offering a button
  // that would quietly do nothing.
  if (permission === "denied" || permission === "unsupported") {
    return (
      <Alert variant="info" role="status">
        <Ban aria-hidden />
        <AlertDescription>
          {permission === "unsupported" ? t("locationUnsupported") : t("locationBlocked")}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <button
      type="button"
      onClick={onLocate}
      disabled={isLocating}
      className="flex items-center gap-m corner-l edge-s border-dashed px-l py-l text-start text-body-m transition-colors duration-150 hover:border-primary hover:bg-primary/5 disabled:opacity-60 motion-reduce:transition-none"
    >
      {isLocating ? (
        <Spinner aria-hidden className="size-4 shrink-0" />
      ) : (
        <Crosshair aria-hidden className="size-4 shrink-0 text-primary" />
      )}
      <span className="min-w-0">
        <span className="block font-medium">
          {isLocating ? t("locationLocating") : t("sortByDistance")}
        </span>
        <span className="block text-body-s text-muted-foreground">{t("sortByDistanceHint")}</span>
      </span>
    </button>
  );
};
