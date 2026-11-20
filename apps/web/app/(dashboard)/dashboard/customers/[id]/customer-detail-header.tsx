"use client";

import Link from "next/link";

import { ArrowLeft, Building2, Mail, Pencil, Phone, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { EmailContactPopover } from "@/components/dashboard/email-contact-popover";
import { PhoneContactPopover } from "@/components/dashboard/phone-contact-popover";
import { UserAvatar } from "@/components/dashboard/shared/user-avatar";
import { formatStoreDate } from "@/lib/utils/store-date";

import type { CustomerDetail } from "./customer-detail.types";
import { CustomerMoreActions } from "./customer-more-actions";

interface CustomerDetailHeaderProps {
  customer: CustomerDetail;
  displayName: string;
  /** The person behind a business record, named under the company. */
  contactName: string | null;
  reservationCount: number;
  timezone: string | null;
  formatLocale: string;
  readOnly: boolean;
  onBack?: () => void;
  onEdit: () => void;
}

/** On a phone, a 44 px chip the whole of which opens the menu; from `sm` up, a line of text. */
const CONTACT_CHIP =
  "relative flex min-w-0 items-center gap-1.5 max-sm:h-11 max-sm:flex-1 max-sm:rounded-lg max-sm:border max-sm:bg-card max-sm:px-3";
const CONTACT_TRIGGER =
  "min-w-0 truncate text-left text-foreground after:absolute after:inset-0 after:content-[''] sm:after:hidden";

/**
 * Who the customer is and how to reach them, with the record's actions.
 * Desktop: name, contact, "Client depuis…", actions on the right. Phone: the
 * "⋯" beside the name, then the contact chips, then the two actions.
 */
export const CustomerDetailHeader = ({
  customer,
  displayName,
  contactName,
  reservationCount,
  timezone,
  formatLocale,
  readOnly,
  onBack,
  onEdit,
}: CustomerDetailHeaderProps) => {
  const t = useTranslations("dashboard.customers");
  const tCommon = useTranslations("common");

  return (
    <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 sm:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] sm:gap-y-1">
      <Button
        variant="ghost"
        size="icon"
        className="-ml-2 max-sm:size-11 sm:row-span-3"
        aria-label={tCommon("back")}
        disabled={readOnly && !onBack}
        render={readOnly ? undefined : <Link href="/dashboard/customers" />}
        onClick={onBack}
      >
        <ArrowLeft className="size-4" />
      </Button>
      <UserAvatar seed={customer.email} size={44} className="sm:row-span-3" />

      <div className="col-start-3 row-start-1 min-w-0 space-y-0.5 sm:space-y-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="min-w-0 text-xl font-bold tracking-tight break-words max-sm:line-clamp-2 sm:truncate sm:text-2xl">
            {displayName}
          </h1>
          {customer.customerType === "business" && (
            <Badge variant="expired" className="font-normal">
              <Building2 className="size-3" />
              {t("customerType.business")}
            </Badge>
          )}
        </div>
        {/* Phone: under the name. From `sm` up, the contact line comes first. */}
        <p className="text-muted-foreground text-sm sm:hidden">
          {t("customerSince")}{" "}
          {formatStoreDate(customer.createdAt, timezone, "MEDIUM_DATE", formatLocale)}
        </p>
      </div>

      <div className="col-span-4 col-start-1 row-start-2 flex flex-wrap gap-x-4 gap-y-2 text-sm sm:col-span-1 sm:col-start-3">
        <span className={CONTACT_CHIP}>
          <Mail className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
          <EmailContactPopover
            email={customer.email}
            disabled={readOnly}
            className={CONTACT_TRIGGER}
          />
        </span>
        {customer.phone && (
          <span className={cn(CONTACT_CHIP, "max-sm:flex-none")}>
            <Phone className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
            <PhoneContactPopover
              phone={customer.phone}
              disabled={readOnly}
              className={cn(CONTACT_TRIGGER, "tabular-nums")}
            />
          </span>
        )}
      </div>

      <p
        className={cn(
          "text-muted-foreground col-span-4 col-start-1 row-start-3 text-sm sm:col-span-1 sm:col-start-3",
          !contactName && !customer.createdVia && "max-sm:hidden",
        )}
      >
        {contactName && `${t("contact")} : ${contactName} · `}
        <span className="max-sm:hidden">
          {t("customerSince")}{" "}
          {formatStoreDate(customer.createdAt, timezone, "MEDIUM_DATE", formatLocale)}
          {customer.createdVia && " · "}
        </span>
        {customer.createdVia &&
          t("detail.createdVia", { channel: t(`channels.${customer.createdVia}`) })}
      </p>

      <div className="col-span-4 col-start-1 row-start-4 flex gap-2 sm:col-span-1 sm:col-start-4 sm:row-start-1">
        <Button
          variant="outline"
          className="max-sm:h-11 max-sm:flex-1"
          disabled={readOnly}
          onClick={onEdit}
        >
          <Pencil className="size-4" />
          {t("detail.edit")}
        </Button>
        <Button
          className="max-sm:h-11 max-sm:flex-[2]"
          disabled={readOnly}
          render={
            readOnly ? undefined : (
              <Link href={`/dashboard/reservations/new?customerId=${customer.id}`} />
            )
          }
        >
          <Plus className="size-4" />
          {t("detail.newReservation")}
        </Button>
      </div>

      <CustomerMoreActions
        customer={{ id: customer.id, displayName, reservationCount }}
        readOnly={readOnly}
        className="col-start-4 row-start-1 max-sm:size-11 sm:col-start-5"
      />
    </div>
  );
};
