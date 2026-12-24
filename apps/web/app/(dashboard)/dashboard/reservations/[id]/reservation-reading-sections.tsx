"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Mail, MapPin, Phone } from "lucide-react";

import { Avatar, AvatarFallback, Button, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import {
  cn,
  formatLocationAddress,
  formatDistance,
  isBusinessBilling,
  resolveReservationBilling,
} from "@louez/utils";

import { AddressContactPopover } from "@/components/dashboard/address-contact-popover";
import { CustomerNotePreview } from "@/components/dashboard/customer-note-preview";
import { EmailContactPopover } from "@/components/dashboard/email-contact-popover";
import { PhoneContactPopover } from "@/components/dashboard/phone-contact-popover";
import { isPlaceholderCustomerEmail } from "@/components/dashboard/util.advisor-conversation";
import { getCustomerNameInitials } from "@/components/dashboard/util.customer-initials";
import { storeLegLocationFromSnapshot } from "@/components/dashboard/util.reservation-store-legs";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { useReservationPage } from "./reservation-page-context";

/**
 * The left column: reading the booking. Flat sections on the page, a hairline
 * between two of them, no card inside a card. Section ids are the counter's
 * scroll targets.
 */
export const ReadingSection = ({
  id,
  title,
  action,
  children,
  className,
  ...rest
}: {
  id?: string;
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  "data-reservation-history"?: boolean;
}) => (
  <section
    {...rest}
    id={id}
    data-reading-section
    className={cn(
      "min-w-0 scroll-mt-[calc(var(--space-xxl)*3)] edge-t-s border-border pt-xxl",
      "first:edge-t-none first:pt-zero",
      className,
    )}
  >
    {title ? (
      <div className="mb-l flex min-h-8 items-center justify-between gap-m">
        <h2 className="text-body-l font-medium">{title}</h2>
        {action}
      </div>
    ) : null}
    {children}
  </section>
);

/** An icon button: always a tooltip naming it, with its key when it has one. */
export const IconAction = ({
  label,
  shortcut,
  dataAttr,
  onClick,
  disabled,
  pressed,
  children,
  className,
}: {
  label: string;
  shortcut?: string;
  dataAttr: string;
  onClick: () => void;
  disabled?: boolean;
  /** A toggle: the panel it opens is shown. */
  pressed?: boolean;
  children: ReactNode;
  className?: string;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          aria-pressed={pressed}
          disabled={disabled}
          data-attr={`reservation-detail.${dataAttr}`}
          className={className}
          onClick={onClick}
        />
      }
    >
      {children}
    </TooltipTrigger>
    <TooltipContent shortcut={shortcut}>{label}</TooltipContent>
  </Tooltip>
);

// ── Customer ─────────────────────────────────────────────────────────────────

/** A reservation read without its customer (an API key without the customers scope) still renders. */
const NO_CUSTOMER = {
  id: "",
  firstName: "",
  lastName: "",
  email: "",
  phone: null,
};

/**
 * Who the reservation is for: initials, name (or company), phone and e-mail
 * (each opens its contact popover), and the way to their page. The reservation
 * page and its edit read the customer with this same row.
 */
export const CustomerRow = ({
  customer,
  name,
  company = null,
  companyNumbers = "",
  address = "",
  readOnly,
}: {
  customer: { id: string; email: string | null; phone: string | null };
  name: string;
  company?: string | null;
  companyNumbers?: string;
  /** Their postal address, on one line (the reservation page). */
  address?: string;
  readOnly: boolean;
}) => {
  const t = useTranslations("dashboard.reservations");
  const href = customer.id ? `/dashboard/customers/${customer.id}` : null;
  const linkable = href !== null && !readOnly;

  return (
    <div className="flex items-start gap-l">
      <Avatar className="size-9 shrink-0 bg-transparent">
        <AvatarFallback className="text-body-s font-medium">
          {getCustomerNameInitials(company || name)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-1 flex-col gap-xxs">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-s">
          <span className="truncate text-body-l font-medium">{company || name}</span>
          {company ? (
            <span className="truncate text-body-m text-muted-foreground">{name}</span>
          ) : null}
        </p>
        {companyNumbers ? (
          <span className="truncate text-body-s text-muted-foreground">{companyNumbers}</span>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center gap-x-l gap-y-xxs text-body-m">
          {customer.phone ? (
            <span className="flex min-w-0 items-center gap-s">
              <Phone aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <PhoneContactPopover
                disabled={readOnly}
                phone={customer.phone}
                className="max-sm:min-h-6"
              />
            </span>
          ) : null}
          <span className="flex min-w-0 items-center gap-s">
            <Mail aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            {customer.email && !isPlaceholderCustomerEmail(customer.email) ? (
              <EmailContactPopover
                disabled={readOnly}
                email={customer.email}
                className="min-w-0 truncate max-sm:min-h-6"
              />
            ) : (
              // The voice agent's placeholder address is not the customer's.
              <span className="text-muted-foreground">{t("emailNotProvided")}</span>
            )}
          </span>
        </div>
        {address ? (
          <span className="flex min-w-0 items-center gap-s text-body-m text-muted-foreground">
            <MapPin aria-hidden className="size-3.5 shrink-0" />
            <span className="min-w-0 truncate">{address}</span>
          </span>
        ) : null}
      </div>
      {/* Their page, in this tab: an arrow, not the new-tab icon. */}
      <Button
        variant="ghost"
        className="-me-m hidden shrink-0 @min-[30rem]/customer:inline-flex"
        disabled={!linkable}
        render={linkable ? <Link href={href} /> : undefined}
        data-attr="reservation-detail.view-customer"
      >
        {t("counter.action.view")}
        <ArrowRight data-slot="icon" />
      </Button>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("viewCustomer")}
              disabled={!linkable}
              className="-me-s shrink-0 @min-[30rem]/customer:hidden"
              render={linkable ? <Link href={href} /> : undefined}
              data-attr="reservation-detail.view-customer"
            />
          }
        >
          <ArrowRight />
        </TooltipTrigger>
        <TooltipContent>{t("viewCustomer")}</TooltipContent>
      </Tooltip>
    </div>
  );
};

export const CustomerSection = ({ customerNote }: { customerNote?: string | null }) => {
  const t = useTranslations("dashboard.reservations");
  const { reservation, readOnly } = useReservationPage();
  const customer = reservation.customer ?? NO_CUSTOMER;
  const name =
    `${customer.firstName ?? ""} ${customer.lastName ?? ""}`.trim() || t("counter.noCustomer");
  // Who this reservation is billed to: the booking's snapshot, the profile for older rows.
  const billing = resolveReservationBilling(reservation, reservation.customer);
  const company = isBusinessBilling(billing) ? billing.companyName : null;
  const companyNumbers = isBusinessBilling(billing)
    ? [billing.companyNumber, billing.vatNumber].filter(Boolean).join(" · ")
    : "";
  // Their postal address, as prod showed it: street, city, postal code.
  const profile = reservation.customer as
    | { address?: string | null; city?: string | null; postalCode?: string | null }
    | null
    | undefined;
  const address = profile?.address?.trim()
    ? [profile.address.trim(), [profile.postalCode, profile.city].filter(Boolean).join(" ")]
        .filter(Boolean)
        .join(", ")
    : "";
  return (
    <ReadingSection id="customer" className="@container/customer">
      <CustomerRow
        customer={customer}
        name={name}
        company={company}
        companyNumbers={companyNumbers}
        address={address}
        readOnly={readOnly}
      />
      {/* On the text's column (past the avatar), its own inset even on every side. */}
      {customerNote?.trim() ? (
        <div className="mt-l ms-[calc(2.25rem+var(--space-l))]">
          <CustomerNotePreview note={customerNote} />
        </div>
      ) : null}
      {/* What they wrote with this booking: the counter's "read the note" lands here. */}
      {reservation.customerNotes ? (
        <figure id="customer-note" className="mt-xl min-w-0 scroll-mt-[calc(var(--space-xxl)*3)]">
          {/* Its label first, as a field's: who wrote it. */}
          <figcaption className="text-body-s text-muted-foreground">
            {customer.firstName
              ? t("counter.when.noteFrom", { name: customer.firstName })
              : t("counter.when.noteFromCustomer")}
          </figcaption>
          <blockquote className="mt-xxs text-body-m whitespace-pre-wrap text-pretty">
            {reservation.customerNotes}
          </blockquote>
        </figure>
      ) : null}
    </ReadingSection>
  );
};

// ── When and where ───────────────────────────────────────────────────────────

interface LocationSnapshotLike {
  type?: string;
  name: string;
  address?: string | null;
  city?: string | null;
  postalCode?: string | null;
  country?: string | null;
}

/** Where a leg happens: a shop (named) or an address (the delivery's). */
interface LegPlace {
  kind: "store" | "address";
  /** The shop's or the location's name, the address's line; null when unknown. */
  name: string | null;
  /** Where the maps go and what is copied; null when the place has no address. */
  maps: { address: string; query: string } | null;
  /** A delivery's distance from the store, formatted; null for a shop or when unknown. */
  distance: string | null;
}

/** The place opens its maps: underlined while it can, plain bold when read-only. */
const PLACE_TRIGGER = cn(
  "inline max-w-full corner-xs text-left font-medium text-wrap text-foreground",
  "underline decoration-muted-foreground/40 underline-offset-4",
  "disabled:no-underline data-disabled:no-underline",
  "enabled:cursor-pointer enabled:hover:text-primary enabled:hover:decoration-primary",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
);

const DAY_MS = 24 * 60 * 60 * 1000;

/** A request turned down ends like a cancellation: the plan is told as one that was. */
const CALLED_OFF = new Set(["cancelled", "rejected", "declined"]);

const isSamePlace = (a: LegPlace, b: LegPlace) =>
  a.kind === b.kind && a.name === b.name && a.maps?.address === b.maps?.address;

/**
 * The booking in one sentence, under its number: when, where and how long,
 * each leg in one order (what, where, when). Who and what are the blocks
 * below; the lateness is the counter's.
 */
export const WhenSentence = ({
  showStoreLocations,
  storeName,
}: {
  showStoreLocations: boolean;
  storeName?: string;
}) => {
  const t = useTranslations("dashboard.reservations");
  const { intl: formatLocale } = useFormatLocale();
  const { reservation, format, readOnly } = useReservationPage();
  const r = reservation;

  const delivery = (
    address: string | null,
    postalCode: string | null,
    city: string | null,
    distance: string | null,
  ): LegPlace => {
    const line = [address, [postalCode, city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    return {
      kind: "address",
      name: line || null,
      maps: line ? { address: line, query: line } : null,
      distance:
        distance && r.distanceUnit
          ? formatDistance(Number(distance), r.distanceUnit, formatLocale)
          : null,
    };
  };
  const inStore = (snapshot: LocationSnapshotLike | null | undefined): LegPlace => {
    // A store with several places names the one of this leg; a single shop, the store.
    const location =
      showStoreLocations && snapshot ? storeLegLocationFromSnapshot(snapshot as never) : null;
    const name = location?.name ?? storeName ?? snapshot?.name ?? null;
    // The maps need the address even where it is not shown: a single shop's snapshot has it.
    const address = location?.address ?? (snapshot ? formatLocationAddress(snapshot) : null);
    return {
      kind: "store",
      name,
      maps: address ? { address, query: [name, address].filter(Boolean).join(", ") } : null,
      distance: null,
    };
  };

  const outbound =
    r.outboundMethod === "address" || (!r.outboundMethod && r.deliveryAddress)
      ? delivery(r.deliveryAddress, r.deliveryPostalCode, r.deliveryCity, r.deliveryDistance)
      : inStore(r.pickupLocationSnapshot ?? r.returnLocationSnapshot);
  const back =
    r.returnMethod === "address" || (!r.returnMethod && r.returnAddress)
      ? delivery(
          r.returnAddress ?? r.deliveryAddress,
          r.returnPostalCode ?? r.deliveryPostalCode,
          r.returnCity ?? r.deliveryCity,
          r.returnDistance,
        )
      : inStore(r.returnLocationSnapshot ?? r.pickupLocationSnapshot);

  const start = new Date(r.startDate);
  const end = new Date(r.endDate);
  // Called off, it reads as the plan it was; otherwise what really happened replaces it.
  const calledOff = CALLED_OFF.has(r.status);
  const pickedUp = !calledOff && r.pickedUpAt ? new Date(r.pickedUpAt) : null;
  const returned = !calledOff && r.returnedAt ? new Date(r.returnedAt) : null;
  const outDate = pickedUp ?? start;
  const backDate = returned ?? end;
  // Back the day it left: the hour alone, the date is already said.
  const sameDay =
    Math.abs(backDate.getTime() - outDate.getTime()) < DAY_MS &&
    format.dateShort(backDate) === format.dateShort(outDate);

  // A plan called off stops drawing the eye: its dates in the sentence's own ink.
  const ink = calledOff ? "font-medium" : "font-medium text-foreground";
  const bold = (chunks: ReactNode) => <strong className={ink}>{chunks}</strong>;
  // A date never breaks inside. It reads short in the sentence and in full
  // on hover and to a screen reader, its instant for the machine.
  const dateTag = (date: Date) => (chunks: ReactNode) => (
    <time dateTime={date.toISOString()} title={format.fullDateTime(date)}>
      <strong className={cn(ink, "whitespace-nowrap")}>{chunks}</strong>
    </time>
  );
  const at = (date: Date, onSameDay: boolean) => () => (
    <span>
      {t.rich("counter.when.at", {
        sameDay: onSameDay ? "yes" : "no",
        date: format.dateTime(date),
        time: format.time(date),
        d: dateTag(date),
      })}
    </span>
  );
  // A delivery's distance, after its address and kept with its last word.
  const distanceTag = (place: LegPlace) => () =>
    place.distance ? (
      <span className="whitespace-nowrap">
        {t("counter.when.distance", { distance: place.distance })}
      </span>
    ) : null;
  const placeTag = (place: LegPlace, leg: "pickup" | "return") => (chunks: ReactNode) =>
    place.maps ? (
      <AddressContactPopover
        address={place.maps.address}
        query={place.maps.query}
        disabled={readOnly}
        dataAttr={`reservation-detail.place-${leg}`}
        className={PLACE_TRIGGER}
      >
        {chunks}
      </AddressContactPopover>
    ) : (
      bold(chunks)
    );

  const kind = (place: LegPlace) => (place.kind === "address" ? "delivery" : "store");
  const unnamed = (place: LegPlace) => (place.name ? "" : "Unnamed");
  const outNode = t.rich("counter.when.out", {
    mode: `${kind(outbound)}${calledOff ? "Cancelled" : pickedUp ? "Done" : ""}${unnamed(outbound)}`,
    name: outbound.name ?? "",
    place: placeTag(outbound, "pickup"),
    distance: distanceTag(outbound),
    at: at(outDate, false),
  });

  const same = isSamePlace(outbound, back);
  const backNode = t.rich("counter.when.back", {
    state: returned ? "done" : pickedUp && r.status === "ongoing" ? "due" : "planned",
    mode: `${kind(back)}${same ? "Same" : unnamed(back)}`,
    name: back.name ?? "",
    place: placeTag(back, "return"),
    distance: distanceTag(back),
    at: at(backDate, sameDay),
  });

  return (
    <p
      id="when"
      className="w-fit max-w-full scroll-mt-[calc(var(--space-xxl)*3)] corner-l bg-muted px-l py-m text-body-m text-pretty text-muted-foreground"
    >
      {t.rich("counter.when.sentence", {
        length: format.length(start, end),
        b: bold,
        // Each leg in its own element: their tags never meet.
        out: () => <span>{outNode}</span>,
        back: () => <span>{backNode}</span>,
      })}
    </p>
  );
};
