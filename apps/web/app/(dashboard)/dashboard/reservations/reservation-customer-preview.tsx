"use client";

import { useRef, useState } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Mail, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";

import { Button, PreviewCard, PreviewCardPopup, PreviewCardTrigger, Skeleton } from "@louez/ui";
import { formatCurrency } from "@louez/utils";

import { EmailContactPopover } from "@/components/dashboard/email-contact-popover";
import { PhoneContactPopover } from "@/components/dashboard/phone-contact-popover";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { orpc } from "@/lib/orpc/react";
import { formatPhoneForDisplay } from "@/lib/sms/phone";
import { formatStoreDate } from "@/lib/utils/store-date";

import type { Reservation } from "./reservations-types";

interface ReservationCustomerPreviewProps {
  customer: NonNullable<Reservation["customer"]>;
  currency: string;
  timezone?: string;
}

/**
 * The customer's name on a reservation card, with what is worth knowing
 * before calling them on hover: how to reach them, how often they rented,
 * what they spent, since when. Read on hover only, by the customer's id, so
 * the reservations list stays as light as it was: the read starts as the
 * pointer arrives, during the preview's delay, and stays fresh for a minute.
 * The card around it is a link: the popup stops its clicks so the customer's
 * own link goes where it says.
 *
 * The email and the phone open the customer page's contact menus (mail apps;
 * call, WhatsApp, SMS; copy). While one is open the preview stays open, even
 * with the pointer over the menu, outside the preview's own box; closed with
 * the pointer away from the preview, it closes the preview too.
 */
// Contact rows: full width like a menu's rows, their hover 4px from the
// popup's edge (the popup's 12px padding less 8px) and its corner the popup's
// 12px less that inset (concentric: 8px).
const customerPreviewQuery = (id: string) => ({
  ...orpc.dashboard.customers.get.queryOptions({ input: { id } }),
  staleTime: 60_000,
});

const CONTACT_ROW =
  "-mx-m flex min-h-8 min-w-0 cursor-pointer items-center gap-s corner-m px-m text-start text-body-s text-muted-foreground outline-none transition-colors duration-100 hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground";

export function ReservationCustomerPreview({
  customer,
  currency,
  timezone,
}: ReservationCustomerPreviewProps) {
  const t = useTranslations("dashboard.customers");
  const tReservations = useTranslations("dashboard.reservations");
  const { intl: formatLocale } = useFormatLocale();
  const [open, setOpen] = useState(false);
  // A contact menu open inside the preview: the menu sits outside the
  // preview's box, so leaving for the menu must not close it.
  const [menuOpen, setMenuOpen] = useState(false);
  const popupRef = useRef<HTMLDivElement>(null);
  const handleOpenChange = (next: boolean) => {
    if (!next && menuOpen) return;
    setOpen(next);
  };
  const handleMenuOpenChange = (next: boolean) => {
    setMenuOpen(next);
    if (!next && !popupRef.current?.matches(":hover")) setOpen(false);
  };
  const name = `${customer.firstName} ${customer.lastName}`.trim();

  const queryClient = useQueryClient();
  const prefetchDetails = () => void queryClient.prefetchQuery(customerPreviewQuery(customer.id));
  const { data: details, isPending } = useQuery({
    ...customerPreviewQuery(customer.id),
    enabled: open,
  });

  return (
    <PreviewCard open={open} onOpenChange={handleOpenChange}>
      <PreviewCardTrigger
        delay={300}
        closeDelay={120}
        onPointerEnter={prefetchDetails}
        onFocus={prefetchDetails}
        render={
          <span className="flex min-w-0 items-center text-foreground decoration-muted-foreground/50 underline-offset-4 hover:underline" />
        }
      >
        <span className="truncate">{name}</span>
      </PreviewCardTrigger>
      <PreviewCardPopup
        side="bottom"
        align="start"
        className="w-72 flex-col gap-l p-l text-wrap"
        ref={popupRef}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="min-w-0 space-y-xxs">
          <p className="truncate font-heavy text-body-m">{details?.companyName || name}</p>
          {details?.companyName && <p className="truncate text-muted-foreground">{name}</p>}
        </div>

        <div className="-my-xs flex flex-col">
          {customer.email && (
            <EmailContactPopover
              email={customer.email}
              className={CONTACT_ROW}
              onOpenChange={handleMenuOpenChange}
            >
              <Mail className="size-3.5 shrink-0" />
              <span className="truncate">{customer.email}</span>
            </EmailContactPopover>
          )}
          {isPending ? (
            <Skeleton className="my-s h-4 w-32" />
          ) : (
            details?.phone && (
              <PhoneContactPopover
                phone={details.phone}
                className={CONTACT_ROW}
                onOpenChange={handleMenuOpenChange}
              >
                <Phone className="size-3.5 shrink-0" />
                <span className="font-data">{formatPhoneForDisplay(details.phone)}</span>
              </PhoneContactPopover>
            )
          )}
        </div>

        <dl className="space-y-xs border-t pt-l text-body-s">
          {[
            [t("totalReservations"), details ? String(details.reservationCount) : null],
            [
              t("totalSpent"),
              details
                ? formatCurrency(Number.parseFloat(details.totalSpent), currency, formatLocale)
                : null,
            ],
            [
              t("customerSince"),
              details
                ? formatStoreDate(details.createdAt, timezone, "SHORT_DATE", formatLocale)
                : null,
            ],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-l">
              <dt className="truncate text-muted-foreground">{label}</dt>
              <dd className="shrink-0 font-medium text-foreground">
                {value ?? (isPending ? <Skeleton className="h-4 w-10" /> : "—")}
              </dd>
            </div>
          ))}
        </dl>

        {/* The popup's main action spans its width; inside a rounded
            rectangle a rounded rectangle too, not the pill (concentric: the
            popup's 12px corner less its 12px padding, floored at corner-s). */}
        <Button
          variant="outline"
          className="w-full corner-s in-[.theme-lagon]:corner-s"
          render={<Link href={`/dashboard/customers/${customer.id}`} />}
        >
          {tReservations("viewCustomer")}
          <ArrowUpRight data-slot="icon" className="size-3.5" />
        </Button>
      </PreviewCardPopup>
    </PreviewCard>
  );
}
