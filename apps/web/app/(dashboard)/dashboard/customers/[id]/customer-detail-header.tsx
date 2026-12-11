"use client";

import Link from "next/link";

import { ArrowLeft, Building2, Mail, Pencil, Phone, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import {
  DetailHeader,
  DetailHeaderActions,
  DetailHeaderContent,
  DetailHeaderLeading,
  DetailHeaderMeta,
  DetailHeaderTitle,
} from "@louez/ui/components/page-header";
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

/**
 * On a phone, a chip the whole of which opens the menu (44 px under a finger);
 * from `sm` up, a line of text.
 */
const CONTACT_CHIP =
  "relative flex min-w-0 items-center gap-s max-sm:h-9 max-sm:pointer-coarse:h-11 max-sm:flex-1 max-sm:corner-m max-sm:edge-s max-sm:bg-card max-sm:px-l";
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
    <DetailHeader className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-start gap-x-l gap-y-l sm:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] sm:gap-y-xs">
      <DetailHeaderLeading className="-ml-m flex sm:row-span-3">
        <Button
          variant="ghost"
          size="icon"
          touch
          aria-label={tCommon("back")}
          disabled={readOnly && !onBack}
          render={readOnly ? undefined : <Link href="/dashboard/customers" />}
          onClick={onBack}
        >
          <ArrowLeft className="size-4" />
        </Button>
      </DetailHeaderLeading>
      <UserAvatar seed={customer.email} size={44} className="sm:row-span-3" />

      <DetailHeaderContent className="col-start-3 row-start-1 sm:space-y-zero">
        <div className="flex flex-wrap items-center gap-x-m gap-y-xs">
          <DetailHeaderTitle className="min-w-0 break-words max-sm:line-clamp-2 max-sm:whitespace-normal">
            {displayName}
          </DetailHeaderTitle>
          {customer.customerType === "business" && (
            <DetailHeaderMeta>
              <Badge variant="secondary" className="font-regular">
                <Building2 className="size-3" />
                {t("customerType.business")}
              </Badge>
            </DetailHeaderMeta>
          )}
        </div>
        {/* Phone: under the name. From `sm` up, the contact line comes first. */}
        <p className="text-muted-foreground text-body-m sm:hidden">
          {t("customerSince")}{" "}
          {formatStoreDate(customer.createdAt, timezone, "MEDIUM_DATE", formatLocale)}
        </p>
      </DetailHeaderContent>

      <div className="col-span-4 col-start-1 row-start-2 flex flex-wrap gap-x-xl gap-y-m text-body-m sm:col-span-1 sm:col-start-3">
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
          "text-muted-foreground col-span-4 col-start-1 row-start-3 text-body-m sm:col-span-1 sm:col-start-3",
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

      <DetailHeaderActions className="col-span-4 col-start-1 row-start-4 sm:col-span-1 sm:col-start-4 sm:row-start-1">
        <Button
          variant="outline"
          touch
          className="max-sm:flex-1"
          disabled={readOnly}
          onClick={onEdit}
        >
          <Pencil className="size-4" />
          {t("detail.edit")}
        </Button>
        <Button
          touch
          className="max-sm:flex-[2]"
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
      </DetailHeaderActions>

      <CustomerMoreActions
        customer={{ id: customer.id, displayName, reservationCount }}
        readOnly={readOnly}
        // The menu's Button takes no `touch` through this component: the same 44 px by hand.
        className="col-start-4 row-start-1 pointer-coarse:size-11 sm:col-start-5"
      />
    </DetailHeader>
  );
};
