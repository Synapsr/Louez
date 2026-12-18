"use client";
import type { BrowserCatalog } from "@/lib/demo/browser-catalog";
import { DashboardSceneFrame } from "./dashboard-scene-frame";
import { ReservationDetailClient } from "@/app/(dashboard)/dashboard/reservations/[id]/reservation-detail-client";
import type { ReservationStatus } from "@/app/(dashboard)/dashboard/reservations/reservations-types";
import type { RentalPeriodValue } from "@/components/storefront/date-picker/core/types";
import type { DemoBooking } from "@/lib/landing-demos/fixtures";
import { createDemoReservationDetail } from "@/lib/landing-demos/reservation-detail";
import { useDemoLocale } from "./use-demo-locale";

export const ReservationScene = ({
  catalog,
  children,
  period,
  booking,
  reservationIndex,
  onNavigate,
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
  return (
    <DashboardSceneFrame
      page="reservations"
      pages={["dashboard", "reservations"]}
      onNavigate={(page) => onNavigate(page === "dashboard" ? "dashboard" : "reservations")}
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
