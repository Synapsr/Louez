"use client";

import { AlertTriangle, Check, FileText, Mail, MailX, PenLine } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Badge,
  Button,
  Drawer,
  DrawerClose,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  Separator,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { getCustomerDisplayName } from "@/components/dashboard/util.customer-display-name";
import { ProductImage } from "@/components/product/product-image";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useFormatMoney } from "@/hooks/use-format-money";
import { formatStoreDate } from "@/lib/utils/store-date";

import type { AvailabilityWarning, Customer, PeriodWarning } from "../types";
import type { ReservationRecapDeliveryLeg, ReservationRecapItemLine } from "../utils/recap-lines";
import type { TulipInsuranceDisplay } from "../utils/tulip-line-insurance";
import { useTulipInsuranceSummaryRow } from "./new-reservation-tulip-insurance";

interface NewReservationConfirmDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Quote mode relabels the sheet and says the stock is not held yet; the recap itself is identical. */
  asQuote: boolean;
  /** A bottom sheet on the stacked layout, a side panel next to the form on a wide screen. */
  position: "bottom" | "right";
  isSubmitting: boolean;
  onConfirm: () => void;

  customer: Customer | undefined;
  isNewCustomer: boolean;

  startDate: Date | undefined;
  endDate: Date | undefined;
  durationLabel: string;
  timezone: string | undefined;

  itemLines: ReservationRecapItemLine[];

  outboundLeg: ReservationRecapDeliveryLeg | null;
  returnLeg: ReservationRecapDeliveryLeg | null;

  subtotal: number;
  /** How the insurance reads (utils/tulip-line-insurance.ts). */
  tulipInsurance: TulipInsuranceDisplay;
  deliveryFee: number;
  discountAmount: number;
  /** Deposit after any manual override, i.e. what will actually be held. */
  deposit: number;
  /** The total the creation writes, tax included: the tax engine's. */
  total: number;
  /** Taxes on: the mode the prices read in, and the tax added on top of prices given before tax. */
  taxDisplay: { mode: "inclusive" | "exclusive"; taxOnTop: number } | null;

  /** Resolved server-side rule, not the raw toggle — a quote always mails. */
  willSendConfirmationEmail: boolean;
  periodWarnings: PeriodWarning[];
  availabilityWarnings: AvailabilityWarning[];
}

/**
 * Last-mile recap before a reservation is written, shown on the stacked
 * layout where the summary panel sits below the fold and the action bar is
 * the only thing in reach, and before any quote, which leaves for a customer.
 * Read-only by design: correcting anything means closing the sheet and going
 * back to the field that owns it.
 */
export function NewReservationConfirmDrawer({
  open,
  onOpenChange,
  asQuote,
  position,
  isSubmitting,
  onConfirm,
  customer,
  isNewCustomer,
  startDate,
  endDate,
  durationLabel,
  timezone,
  itemLines,
  outboundLeg,
  returnLeg,
  subtotal,
  tulipInsurance,
  deliveryFee,
  discountAmount,
  deposit,
  total,
  taxDisplay,
  willSendConfirmationEmail,
  periodWarnings,
  availabilityWarnings,
}: NewReservationConfirmDrawerProps) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const insuranceRow = useTulipInsuranceSummaryRow(tulipInsurance);
  const tCheckout = useTranslations("storefront.checkout");
  const tCommon = useTranslations("common");
  const { intl: formatLocale } = useFormatLocale();
  const formatMoney = useFormatMoney();

  const hasRuleWarnings = periodWarnings.length > 0 || availabilityWarnings.length > 0;
  // A quote always has one: it holds no stock until accepted.
  const hasWarnings = asQuote || hasRuleWarnings;
  const hasDelivery = Boolean(outboundLeg || returnLeg);
  const legs = [
    { id: "outbound", label: t("outboundLeg"), leg: outboundLeg },
    { id: "return", label: t("returnLeg"), leg: returnLeg },
  ].filter((entry) => entry.leg !== null);

  return (
    <Drawer position={position} open={open} onOpenChange={onOpenChange}>
      <DrawerPopup>
        <DrawerHeader>
          <DrawerTitle>
            {asQuote ? t("confirmDrawer.titleQuote") : t("confirmDrawer.title")}
          </DrawerTitle>
          <DrawerDescription>
            {asQuote ? t("confirmDrawer.descriptionQuote") : t("confirmDrawer.description")}
          </DrawerDescription>
        </DrawerHeader>

        <DrawerPanel className="space-y-xl">
          {/* Warnings lead: they are the only reason to back out of this sheet. */}
          {hasWarnings && (
            // Amber only for a real warning: the quote's note alone is information.
            <div
              className={cn(
                "space-y-m corner-l px-l py-l",
                hasRuleWarnings ? "bg-warning/10" : "bg-muted",
              )}
            >
              <p className="flex items-center gap-m text-body-s font-heavy">
                <AlertTriangle
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    hasRuleWarnings ? "text-warning" : "text-muted-foreground",
                  )}
                />
                {t("confirmDrawer.warningsTitle")}
              </p>
              <ul className="space-y-s">
                {periodWarnings.map((warning, index) => (
                  <li
                    key={`${warning.type}-${warning.field}-${index}`}
                    className="text-muted-foreground text-body-s"
                  >
                    {warning.message}
                  </li>
                ))}
                {availabilityWarnings.map((warning) => (
                  <li key={warning.productId} className="text-muted-foreground text-body-s">
                    {t("warnings.productConflict", { name: warning.productName })} —{" "}
                    {t("warnings.productConflictDetails", {
                      requested: warning.requestedQuantity,
                      available: warning.availableQuantity,
                    })}
                  </li>
                ))}
                {asQuote && (
                  <li className="text-muted-foreground text-body-s">
                    {t("confirmDrawer.quoteHoldsNoStock")}
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* Customer */}
          {customer && (
            <div className="space-y-xs">
              <p className="text-muted-foreground text-body-s font-medium uppercase">
                {t("customer")}
              </p>
              <div className="flex items-center justify-between gap-m">
                <p className="truncate text-body-m font-medium">
                  {getCustomerDisplayName(customer)}
                </p>
                {isNewCustomer && (
                  <Badge variant="progress" size="xs" className="shrink-0">
                    {t("newCustomerBadge")}
                  </Badge>
                )}
              </div>
              {customer.email && (
                <p className="text-muted-foreground truncate text-body-s">{customer.email}</p>
              )}
            </div>
          )}

          {/* Period */}
          {startDate && endDate && (
            <div className="space-y-xs">
              <p className="text-muted-foreground text-body-s font-medium uppercase">
                {t("period")}
              </p>
              <div className="flex items-baseline justify-between gap-l text-body-m">
                <span className="text-muted-foreground">{t("startDate")}</span>
                <span className="tabular-nums">
                  {formatStoreDate(startDate, timezone, "d MMM yyyy HH:mm", formatLocale)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-l text-body-m">
                <span className="text-muted-foreground">{t("endDate")}</span>
                <span className="tabular-nums">
                  {formatStoreDate(endDate, timezone, "d MMM yyyy HH:mm", formatLocale)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-l text-body-m font-medium">
                <span>{t("duration")}</span>
                <span>{durationLabel}</span>
              </div>
            </div>
          )}

          {/* Items */}
          <div className="space-y-s">
            <p className="text-muted-foreground text-body-s font-medium uppercase">
              {t("products")}
            </p>
            <ul className="space-y-m">
              {itemLines.map((line) => (
                <li key={line.id} className="flex items-center gap-l text-body-m">
                  {/* A thumbnail, as in the basket: the product is known at a glance. */}
                  {line.isCustomItem ? (
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center",
                        "corner-s",
                        "bg-muted text-muted-foreground",
                      )}
                    >
                      <PenLine className="size-3.5" />
                    </span>
                  ) : (
                    <ProductImage
                      src={line.imageUrl}
                      alt={line.name}
                      sizes="36px"
                      containerClassName="h-9 shrink-0 rounded-md"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-xxs">
                    <p title={line.name} className="line-clamp-2 font-medium wrap-break-word">
                      <span className="text-muted-foreground tabular-nums">{line.quantity}× </span>
                      {line.name}
                    </p>
                    {line.attributes.length > 0 && (
                      <p className="text-muted-foreground truncate text-body-s">
                        {line.attributes.join(" · ")}
                      </p>
                    )}
                    {line.hasPriceOverride && (
                      <p className="text-body-s text-warning-ink">{t("priceOverride.modified")}</p>
                    )}
                  </div>
                  <span className="shrink-0 tabular-nums">{formatMoney(line.total)}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Delivery */}
          {hasDelivery && (
            <div className="space-y-s">
              <p className="text-muted-foreground text-body-s font-medium uppercase">
                {t("deliveryTitle")}
              </p>
              {legs.map(({ id, label, leg }) => (
                <div key={id} className="flex items-start justify-between gap-l text-body-m">
                  <div className="min-w-0">
                    <p className="text-muted-foreground text-body-s">{label}</p>
                    <p className="truncate">
                      {leg?.label ??
                        (leg?.method === "address" ? t("deliveryYes") : t("storeLocationFallback"))}
                    </p>
                  </div>
                  {(leg?.fee ?? 0) > 0 && (
                    <span className="shrink-0 tabular-nums">{formatMoney(leg?.fee ?? 0)}</span>
                  )}
                </div>
              ))}
            </div>
          )}

          <Separator />

          {/* Totals */}
          <div className="space-y-s text-body-m">
            <div className="flex items-baseline justify-between gap-l">
              <span className="text-muted-foreground">{t("subtotal")}</span>
              <span className="tabular-nums">{formatMoney(subtotal)}</span>
            </div>
            {insuranceRow && (
              <div className="flex items-baseline justify-between gap-l">
                <span className="text-muted-foreground">{insuranceRow.label}</span>
                <span className={insuranceRow.muted ? "text-muted-foreground" : "tabular-nums"}>
                  {insuranceRow.value}
                </span>
              </div>
            )}
            {discountAmount > 0 && (
              <div className="flex items-baseline justify-between gap-l">
                <span className="text-muted-foreground">{t("globalDiscount.label")}</span>
                <span className="tabular-nums">-{formatMoney(discountAmount)}</span>
              </div>
            )}
            {deliveryFee > 0 && (
              <div className="flex items-baseline justify-between gap-l">
                <span className="text-muted-foreground">{t("totalDeliveryFee")}</span>
                <span className="tabular-nums">{formatMoney(deliveryFee)}</span>
              </div>
            )}

            {taxDisplay?.mode === "exclusive" && (
              <div className="flex items-baseline justify-between gap-l">
                <span className="text-muted-foreground">{t("taxLine")}</span>
                <span className="tabular-nums">{formatMoney(taxDisplay.taxOnTop)}</span>
              </div>
            )}

            <Separator className="my-m" />

            <div className="flex items-baseline justify-between gap-l text-body-l font-heavy">
              <span>{t("total")}</span>
              <span className="tabular-nums">{formatMoney(total)}</span>
            </div>
            {taxDisplay && (
              <p className="text-muted-foreground text-body-s">
                {tCheckout(
                  taxDisplay.mode === "inclusive" ? "pricesIncludeTax" : "pricesExcludeTax",
                )}
              </p>
            )}
            {/* The deposit after the total, as on main: held, not charged. */}
            <div className="flex items-baseline justify-between gap-l">
              <span className="text-muted-foreground">{t("deposit")}</span>
              <span className="tabular-nums">{formatMoney(deposit)}</span>
            </div>
          </div>

          {/* What happens on confirm, spelled out — the toggle itself lives in
              the summary panel and is not reachable from here. */}
          <p className="text-muted-foreground flex items-start gap-m text-body-s">
            {willSendConfirmationEmail ? (
              <Mail className="mt-xxs h-3.5 w-3.5 shrink-0" />
            ) : (
              <MailX className="mt-xxs h-3.5 w-3.5 shrink-0" />
            )}
            <span className="min-w-0 break-words">
              {asQuote && customer?.email
                ? t.rich("confirmDrawer.emailQuote", {
                    email: customer.email,
                    strong: (chunks) => <strong className="text-foreground">{chunks}</strong>,
                  })
                : willSendConfirmationEmail
                  ? t("confirmDrawer.emailOn")
                  : t("confirmDrawer.emailOff")}
            </span>
          </p>
        </DrawerPanel>

        <DrawerFooter>
          <DrawerClose render={<Button type="button" variant="outline" disabled={isSubmitting} />}>
            {tCommon("edit")}
          </DrawerClose>
          <Button type="button" onClick={onConfirm} isPending={isSubmitting}>
            {asQuote ? <FileText data-slot="icon" /> : <Check data-slot="icon" />}
            {asQuote ? t("sendAsQuote") : t("create")}
          </Button>
        </DrawerFooter>
      </DrawerPopup>
    </Drawer>
  );
}
