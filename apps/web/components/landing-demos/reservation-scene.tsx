"use client";
import type { BrowserCatalog } from "@/lib/demo/browser-catalog";
import { DashboardSceneFrame, type DashboardSceneExit } from "./dashboard-scene-frame";
import { ReservationDetailClient } from "@/app/(dashboard)/dashboard/reservations/[id]/reservation-detail-client";
import type { ReservationStatus } from "@/app/(dashboard)/dashboard/reservations/reservations-types";
import type { RentalPeriodValue } from "@/components/storefront/date-picker/core/types";
import type { DemoBooking } from "@/lib/landing-demos/fixtures";
import { createDemoReservationDetail } from "@/lib/landing-demos/reservation-detail";
import { createDemoReservationPages } from "@/lib/landing-demos/reservations";
import { useDemoLocale } from "./use-demo-locale";

export const ReservationScene = ({
  catalog,
  children,
  period,
  booking,
  reservationIndex,
  onNavigate,
  onLeave,
  onPreviewEmail,
  status = "confirmed",
}: {
  catalog?: BrowserCatalog;
  children?: React.ReactNode;
  period: RentalPeriodValue;
  booking: DemoBooking;
  reservationIndex: number;
  status?: ReservationStatus;
  /** Lets the header's email button open the caller's own preview window. */
  onPreviewEmail?: () => void;
  onNavigate: (page: "dashboard" | "reservations") => void;
  /** A destination of the dashboard the scene does not have (dashboard-scene-frame). */
  onLeave?: (exit: DashboardSceneExit) => void;
}) => {
  const locale = useDemoLocale();
  const { reservation, invoices } = createDemoReservationDetail(
    booking,
    period,
    reservationIndex,
    status,
    locale,
    catalog,
  );
  // The sidebar counts the same requests as the list it leads back to.
  const pendingCount = createDemoReservationPages(
    period,
    booking,
    locale,
    false,
    catalog?.products,
  ).rows.filter((row) => row.status === "pending").length;
  return (
    <DashboardSceneFrame
      page="reservations"
      pages={["dashboard", "reservations"]}
      pendingCount={pendingCount}
      onNavigate={(page) => onNavigate(page === "dashboard" ? "dashboard" : "reservations")}
      onLeave={onLeave}
    >
      <div data-demo-scene="reservation">
        {children}
        <ReservationDetailClient
          reservationId={reservation.id}
          initialReservation={reservation}
          storeName={catalog?.name}
          storeSlug="maison-du-velo"
          currency="EUR"
          storeTimezone="Europe/Paris"
          smsConfigured={false}
          stripeConfigured={true}
          onlinePayments={true}
          onlineDeposit="hold"
          inspectionSettings={{ enabled: false, mode: "optional" }}
          showStoreLocations={true}
          departureInspection={null}
          returnInspection={null}
          invoices={invoices}
          canGenerateInvoice={!catalog && invoices.length === 0}
          readOnly
          onPreviewEmail={onPreviewEmail}
          onBack={() => onNavigate("reservations")}
        />
      </div>
    </DashboardSceneFrame>
  );
};
