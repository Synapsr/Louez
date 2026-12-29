import type { ComponentProps, ReactNode } from "react";
import { useTranslations } from "next-intl";
import { StorefrontSection } from "@/components/storefront/ui/storefront-section";
import { BackLink } from "@/components/storefront/ui/back-link";
import { SectionHeader } from "@/components/storefront/ui/section-header";
import type { ReservationStatus } from "@/components/storefront/account/reservation-status.constants";
import { ReservationOutcomeBanner } from "@/components/storefront/account/reservation-outcome-banner";
import { ReservationStatusCard } from "@/components/storefront/account/reservation-status-card";
import { ReservationActions } from "@/components/storefront/account/reservation-actions";
import { ReservationFulfillmentSummary } from "@/components/storefront/account/reservation-fulfillment-summary";
import { ReservationTimeline } from "@/components/storefront/account/reservation-timeline";
import { ReservationItemsCard } from "@/components/storefront/account/reservation-items-card";
import { ReservationUpdatesCard } from "@/components/storefront/account/reservation-updates-card";
import { ReservationDepositCard } from "@/components/storefront/account/reservation-deposit-card";
import { ReturnDateRequestCard } from "@/components/storefront/account/return-date-request-card";
import { ReservationPaymentsCard } from "@/components/storefront/account/reservation-payments-card";
import { ReservationInspectionsCard } from "@/components/storefront/account/reservation-inspections-card";
import { ReservationInvoicesCard } from "@/components/storefront/account/reservation-invoices-card";
import { StoreContactCard } from "@/components/storefront/account/store-contact-card";
import { AccountCard } from "@/components/storefront/account/account-card";
import { ReservationStatusBadge } from "@/components/storefront/account/reservation-status-badge";
import { AddToCalendarButton } from "@/components/storefront/account/add-to-calendar-button";
import { Badge } from "@louez/ui";

export interface ReservationPageViewProps {
  number: string;
  status: ReservationStatus;
  cancelledRequest: boolean;
  periodLabel: string;
  calendarLinks: ComponentProps<typeof AddToCalendarButton>["links"];
  /** A test reservation (lib/test-reservations): marked "Test". */
  isTest?: boolean;
  reviewPrompt?: ReactNode;
  /** A demo store (lib/demo): the way to the same booking on the rental side. */
  demoPrompt?: ReactNode;
  /** How to pay the store outside online payment, while something is left to pay. */
  paymentInstructions?: ReactNode;
  /** Per-unit details the store asks for (sizes, levels…), next to the rented items. */
  rentalDetails?: ReactNode;
  readOnly?: boolean;
  onAcceptQuote?: () => void;
  outcome: ComponentProps<typeof ReservationOutcomeBanner>;
  statusCard: ComponentProps<typeof ReservationStatusCard>;
  actions: ComponentProps<typeof ReservationActions>;
  fulfillment: ComponentProps<typeof ReservationFulfillmentSummary>;
  timeline: ComponentProps<typeof ReservationTimeline>;
  items: ComponentProps<typeof ReservationItemsCard>;
  updates: ComponentProps<typeof ReservationUpdatesCard>;
  deposit: ComponentProps<typeof ReservationDepositCard> | null;
  returnDateRequest: ComponentProps<typeof ReturnDateRequestCard>;
  payments: ComponentProps<typeof ReservationPaymentsCard>;
  inspections: ComponentProps<typeof ReservationInspectionsCard>;
  invoices: ComponentProps<typeof ReservationInvoicesCard>;
  contact: ComponentProps<typeof StoreContactCard>;
}

/** Shared customer detail layout; queries and page effects stay in the route. */
export const ReservationPageView = ({
  number,
  status,
  cancelledRequest,
  periodLabel,
  calendarLinks,
  isTest = false,
  reviewPrompt,
  demoPrompt,
  paymentInstructions,
  rentalDetails,
  readOnly = false,
  onAcceptQuote,
  outcome,
  statusCard,
  actions,
  fulfillment,
  timeline,
  items,
  updates,
  deposit,
  returnDateRequest,
  payments,
  inspections,
  invoices,
  contact,
}: ReservationPageViewProps) => {
  const t = useTranslations("storefront.account");
  const tTestMode = useTranslations("storefront.testMode");
  return (
    <StorefrontSection contentClassName="flex max-w-6xl flex-col gap-4 sm:gap-6">
      <div>
        <BackLink href={readOnly ? "#" : "/account"}>{t("backToAccount")}</BackLink>
        <div className="mt-m flex flex-wrap items-center gap-x-l gap-y-xs">
          <SectionHeader
            level="h1"
            title={t(
              status === "pending" || cancelledRequest ? "requestNumber" : "reservationNumber",
              { number: number },
            )}
            className="mb-zero sm:mb-zero"
          />
          <ReservationStatusBadge status={status} />
          {isTest ? <Badge variant="warning">{tTestMode("badge")}</Badge> : null}
        </div>
        <p className="mt-xs text-body-m text-muted-foreground">{periodLabel}</p>
      </div>

      <ReservationOutcomeBanner {...outcome} />

      {demoPrompt}

      <div className="flex flex-col gap-l corner-xl bg-card p-xl shadow-card sm:flex-row sm:items-center sm:justify-between sm:gap-xxl sm:px-xxl">
        <ReservationStatusCard {...statusCard} />

        <ReservationActions {...actions} readOnly={readOnly} onAcceptQuote={onAcceptQuote} />
      </div>

      {paymentInstructions}

      {reviewPrompt}

      <div className="grid items-start gap-xxl lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-xxl">
          <AccountCard
            title={t("timeline.title")}
            aside={
              ["confirmed", "ongoing", "completed"].includes(status) ? (
                <AddToCalendarButton links={calendarLinks} readOnly={readOnly} />
              ) : null
            }
          >
            <ReservationFulfillmentSummary {...fulfillment} />
            <ReservationTimeline {...timeline} />
          </AccountCard>

          <ReservationItemsCard {...items} />

          {rentalDetails}

          <ReservationUpdatesCard {...updates} />
        </div>
        <aside className="flex min-w-0 flex-col gap-xxl">
          {deposit ? <ReservationDepositCard {...deposit} /> : null}
          <ReturnDateRequestCard {...returnDateRequest} readOnly={readOnly} />
          <ReservationPaymentsCard {...payments} />

          <ReservationInspectionsCard {...inspections} />

          <ReservationInvoicesCard {...invoices} />

          <StoreContactCard {...contact} autoFocus={!readOnly} />
        </aside>
      </div>
    </StorefrontSection>
  );
};
