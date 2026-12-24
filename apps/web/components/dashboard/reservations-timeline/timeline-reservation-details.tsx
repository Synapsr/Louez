"use client";

import { useTranslations } from "next-intl";

import { DeliveryTruckIcon, ExternalLinkIcon, ReturnTruckIcon } from "@louez/ui/icons";
import { cn, formatCurrency } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { useStoreTimezone } from "@/contexts/store-context";
import { formatWrittenDate, formatStoreTime } from "@/lib/utils/store-date";

import { getTimelineRentalAmount, type TimelineReservation } from "./timeline-utils";

/**
 * In the back office a tooltip is ink (`.theme-lagon`), and these details show
 * both in a planning bar's tooltip and in its mobile drawer. On ink, text takes
 * the tooltip's colours; the drawer keeps the page's. The hover colour is
 * `!` because dark lagon repaints `hover:text-primary` later at the same
 * specificity, which would put light ink on the light tooltip.
 */
export const ON_TOOLTIP_TEXT =
  "in-[.theme-lagon_[data-slot=tooltip-popup]]:text-primary-foreground in-[.theme-lagon_[data-slot=tooltip-popup]]:hover:text-primary-foreground!";
export const ON_TOOLTIP_MUTED =
  "in-[.theme-lagon_[data-slot=tooltip-popup]]:text-primary-foreground/60";
const ON_TOOLTIP_DIVIDER =
  "in-[.theme-lagon_[data-slot=tooltip-popup]]:border-primary-foreground/20";

interface TimelineReservationDetailsProps {
  reservation: TimelineReservation;
  currency: string;
  locale: string;
}

export const TimelineReservationDetails = ({
  reservation,
  currency,
  locale,
}: TimelineReservationDetailsProps) => {
  const t = useTranslations("dashboard.reservations");
  const timezone = useStoreTimezone();
  const hasDelivery = Boolean(
    reservation.outboundDeliveryAddress || reservation.returnDeliveryAddress,
  );

  return (
    <>
      {reservation.items && reservation.items.length > 0 && (
        <div className={cn("edge-t-s pt-xl md:pt-s", ON_TOOLTIP_DIVIDER)}>
          <ul className="-mx-xs space-y-xs text-body-m md:space-y-xxs md:text-body-s">
            {reservation.items.map((item) => {
              const content = (
                <>
                  <ProductImage
                    src={item.imageUrl}
                    alt={item.name}
                    containerClassName="w-10 shrink-0 rounded md:w-8"
                    sizes="(max-width: 767px) 40px, 32px"
                  />
                  <span className={cn("text-foreground min-w-0 flex-1 truncate", ON_TOOLTIP_TEXT)}>
                    {item.name}
                  </span>
                  {item.quantity > 1 && (
                    <span
                      className={cn(
                        "text-muted-foreground shrink-0 font-heavy tabular-nums",
                        ON_TOOLTIP_MUTED,
                      )}
                    >
                      ×{item.quantity}
                    </span>
                  )}
                </>
              );
              const rowClassName = "flex items-center gap-m corner-s px-xs py-s md:py-xxs";

              if (!item.productId) {
                return (
                  <li key={item.name} className={rowClassName}>
                    {content}
                    <span aria-hidden="true" className="h-3 w-3 shrink-0" />
                  </li>
                );
              }

              return (
                <li key={item.productId}>
                  <a
                    href={`/dashboard/products/${encodeURIComponent(item.productId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      rowClassName,
                      "hover:bg-accent focus-visible:ring-ring group transition-colors focus-visible:ring-2 focus-visible:outline-none",
                      "in-[.theme-lagon_[data-slot=tooltip-popup]]:hover:bg-primary-foreground/10",
                    )}
                  >
                    {content}
                    <ExternalLinkIcon
                      className={cn(
                        "text-muted-foreground h-3 w-3 shrink-0 opacity-60 transition-opacity md:opacity-0 md:group-hover:opacity-100",
                        ON_TOOLTIP_MUTED,
                      )}
                    />
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {hasDelivery && (
        <div
          className={cn(
            "space-y-l",
            "edge-t-s pt-xl",
            ON_TOOLTIP_DIVIDER,
            "text-body-m",
            "text-muted-foreground",
            ON_TOOLTIP_MUTED,
            "md:space-y-s md:pt-s md:text-body-s",
          )}
        >
          {reservation.outboundDeliveryAddress && (
            <div className="space-y-xxs">
              <span
                className={cn("text-muted-foreground flex items-center gap-xs", ON_TOOLTIP_MUTED)}
              >
                <DeliveryTruckIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0"
                  strokeWidth={1.75}
                />
                {t("deliveryAddressLabel")}
              </span>
              <a
                data-reservation-delivery-link="outbound"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(reservation.outboundDeliveryAddress)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "text-foreground hover:text-primary inline-flex items-start gap-xs font-medium",
                  ON_TOOLTIP_TEXT,
                )}
              >
                <span>{reservation.outboundDeliveryAddress}</span>
                <ExternalLinkIcon className="mt-xxs h-3 w-3 shrink-0" />
              </a>
            </div>
          )}
          {reservation.returnDeliveryAddress && (
            <div className="space-y-xxs">
              <span
                className={cn("text-muted-foreground flex items-center gap-xs", ON_TOOLTIP_MUTED)}
              >
                <ReturnTruckIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0"
                  strokeWidth={1.75}
                />
                {t("returnAddressLabel")}
              </span>
              <a
                data-reservation-delivery-link="return"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(reservation.returnDeliveryAddress)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "text-foreground hover:text-primary inline-flex items-start gap-xs font-medium",
                  ON_TOOLTIP_TEXT,
                )}
              >
                <span>{reservation.returnDeliveryAddress}</span>
                <ExternalLinkIcon className="mt-xxs h-3 w-3 shrink-0" />
              </a>
            </div>
          )}
        </div>
      )}

      <div
        className={cn(
          "space-y-m",
          "edge-t-s pt-xl",
          ON_TOOLTIP_DIVIDER,
          "text-body-m",
          "text-muted-foreground",
          ON_TOOLTIP_MUTED,
          "md:space-y-xs md:pt-s md:text-body-s",
        )}
      >
        <div className="flex items-center justify-between gap-l">
          <span className={cn("text-muted-foreground", ON_TOOLTIP_MUTED)}>{t("periodStart")}</span>
          <span>
            {formatWrittenDate(reservation.startDate, timezone, "shortDay", locale)}{" "}
            <span className="tabular-nums">
              {formatStoreTime(reservation.startDate, timezone, locale)}
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-l">
          <span className={cn("text-muted-foreground", ON_TOOLTIP_MUTED)}>{t("periodEnd")}</span>
          <span>
            {formatWrittenDate(reservation.endDate, timezone, "shortDay", locale)}{" "}
            <span className="tabular-nums">
              {formatStoreTime(reservation.endDate, timezone, locale)}
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-l pt-xxs font-medium">
          <span className={cn("text-muted-foreground", ON_TOOLTIP_MUTED)}>{t("totalAmount")}</span>
          <span className={cn("text-foreground tabular-nums", ON_TOOLTIP_TEXT)}>
            {formatCurrency(getTimelineRentalAmount(reservation), currency, locale)}
          </span>
        </div>
      </div>
    </>
  );
};
