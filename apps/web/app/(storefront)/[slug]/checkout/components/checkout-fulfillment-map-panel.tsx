"use client";

import { Maximize2, Navigation, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";
import { CheckoutDeliveryLegSummary } from "./checkout-delivery-leg-summary";

import {
  CheckoutFulfillmentMap,
  type FulfillmentMapPin,
  type FulfillmentMapRadius,
} from "./checkout-fulfillment-map";

interface CheckoutFulfillmentMapPanelProps {
  pins: FulfillmentMapPin[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  radius: FulfillmentMapRadius | null;
  link: { from: [number, number]; to: [number, number] } | null;
  /** Google Maps directions for the selected location; null in delivery mode. */
  directionsHref: string | null;
  /** Distance and price for a delivery leg, once both are known. */
  summary: string | null;
  isExpanded: boolean;
  onExpandedChange: (isExpanded: boolean) => void;
  /**
   * Hidden panels stay mounted so the map is never torn down and rebuilt when
   * the customer moves between legs.
   */
  isHidden: boolean;
}

/** The map plus the controls that sit on top of it. */
export const CheckoutFulfillmentMapPanel = ({
  pins,
  selectedId,
  onSelect,
  radius,
  link,
  directionsHref,
  summary,
  isExpanded,
  onExpandedChange,
  isHidden,
}: CheckoutFulfillmentMapPanelProps) => {
  const t = useTranslations("storefront.checkout");

  return (
    <div
      hidden={isHidden}
      className={cn(isExpanded && "fixed inset-0 z-50 bg-background p-l", isHidden && "hidden")}
    >
      <CheckoutFulfillmentMap
        className={cn("corner-xl edge-s bg-muted", isExpanded ? "h-full" : "h-64 sm:h-72 lg:h-80")}
        pins={pins}
        selectedId={selectedId}
        onSelect={onSelect}
        radius={radius}
        link={link}
        overlay={
          // The map's credits run along its bottom edge, across a phone's whole
          // width: there the summary takes the top row, beside the expand button.
          <div className="grid h-full grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)] gap-m p-m">
            <div className="col-start-2 row-start-1">
              <button
                type="button"
                onClick={() => onExpandedChange(!isExpanded)}
                aria-label={isExpanded ? t("mapCollapse") : t("mapExpand")}
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center",
                  "corner-full",
                  "pointer-events-auto bg-background/95 shadow-raised backdrop-blur",
                  "hover:bg-accent",
                )}
              >
                {isExpanded ? (
                  <X aria-hidden className="size-4" />
                ) : (
                  <Maximize2 aria-hidden className="size-4" />
                )}
              </button>
            </div>

            <div className="col-start-1 row-start-1 flex min-h-8 items-center sm:row-start-2 sm:items-end">
              {summary ? (
                <CheckoutDeliveryLegSummary summary={summary} />
              ) : directionsHref ? (
                <a
                  href={directionsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    "inline-flex items-center gap-s",
                    "corner-full px-l py-s",
                    "text-body-s font-medium",
                    "pointer-events-auto bg-background/95 shadow-raised backdrop-blur",
                    "hover:bg-accent",
                  )}
                >
                  <Navigation aria-hidden className="size-3.5" />
                  {t("getDirections")}
                </a>
              ) : null}
            </div>
          </div>
        }
      />
    </div>
  );
};
