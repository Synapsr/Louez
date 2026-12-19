"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { parseAsStringLiteral, useQueryState } from "nuqs";

import { CalendarRange } from "lucide-react";
import { useTranslations } from "next-intl";

import { CardContent, CardHeader, CardTitle } from "@louez/ui";
import type { StockKind } from "@louez/types";

import { ReservationsCalendarView } from "@/app/(dashboard)/dashboard/reservations/calendar/calendar-view";
import type { Product as CalendarProduct } from "@/app/(dashboard)/dashboard/reservations/calendar/types";
import { ReservationsViewSwitcher } from "@/app/(dashboard)/dashboard/reservations/reservations-view-switcher";
import { createDashboardReturnTo } from "@/lib/dashboard/util.reservation-navigation";

import {
  ReservationConfirmDialogs,
  useReservationActions,
} from "@/app/(dashboard)/dashboard/reservations/reservations-actions";
import { ReservationsCardView } from "@/app/(dashboard)/dashboard/reservations/reservations-card-view";
import type { Reservation } from "@/app/(dashboard)/dashboard/reservations/reservations-types";
import type { StoreTargetStatus } from "@louez/api/contracts/reservations";
import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";

import type { ProductTimelineData } from "./reservations-timeline/types";

import { ProductReservationsTimeline } from "./reservations-timeline/product-reservations-timeline";

interface ProductReservationsSectionBodyProps {
  reservationsPage: { items: Reservation[]; total: number };
  currency: string;
  timezone?: string;
  productId: string;
  trackUnits: boolean;
  stockKind: StockKind;
  units: { id: string; identifier: string }[];
  quantity: number;
  readOnly?: boolean;
  /** Drag-to-create on the timeline; off for an archived product. */
  canCreate?: boolean;
  data?: ProductTimelineData;
  initialDate?: Date;
  onOpenReservation?: (id: string) => void;
  getReservationHref?: (id: string) => string;
  /**
   * The store and this product as the Calendrier reads them: with them the
   * section offers Liste | Calendrier | Planning, the page's own views.
   */
  storeId?: string;
  calendarProduct?: CalendarProduct;
}

const PRODUCT_VIEWS = ["list", "calendar", "planning"] as const;
type ProductReservationsView = (typeof PRODUCT_VIEWS)[number];

/**
 * The view as the URL names it. `calendar` named the planning before the
 * month calendar came (bookmarks, links in emails): it still opens the
 * planning, and the month calendar is `month` in the URL.
 */
const URL_VIEWS = ["list", "month", "planning", "calendar"] as const;
type UrlView = (typeof URL_VIEWS)[number];
const viewFromUrl = (value: UrlView): ProductReservationsView =>
  value === "month" ? "calendar" : value === "calendar" ? "planning" : value;
const urlFromView = (view: ProductReservationsView): UrlView =>
  view === "calendar" ? "month" : view;

export const ProductReservationsSectionBody = ({
  reservationsPage,
  currency,
  timezone,
  productId,
  trackUnits,
  stockKind,
  units,
  quantity,
  readOnly = false,
  canCreate = true,
  data,
  initialDate,
  onOpenReservation,
  getReservationHref,
  storeId,
  calendarProduct,
}: ProductReservationsSectionBodyProps) => {
  const t = useTranslations("dashboard.products.detail.reservations");
  const router = useRouter();

  // View mode is URL-persisted (`resaView`) so timeline links are shareable.
  // The planning (one row per unit) opens first, as before.
  const [storedUrlView, setUrlView] = useQueryState(
    "resaView",
    parseAsStringLiteral(URL_VIEWS).withDefault("planning").withOptions({ history: "replace" }),
  );
  const storedViewMode = viewFromUrl(storedUrlView);
  const setViewMode = (view: ProductReservationsView) => setUrlView(urlFromView(view));

  const canShowCalendar = Boolean(storeId && calendarProduct);
  const viewMode: ProductReservationsView = readOnly
    ? "planning"
    : storedViewMode === "calendar" && !canShowCalendar
      ? "planning"
      : storedViewMode;

  // The reservations page's own switcher, with the same three views. Not in
  // the read-only demo, which only plays the planning.
  const viewSwitch = readOnly ? null : (
    <ReservationsViewSwitcher
      view={viewMode}
      onViewChange={(next) => void setViewMode(next)}
      views={canShowCalendar ? PRODUCT_VIEWS : ["list", "planning"]}
    />
  );

  // Shared quick actions (accept / reject / picked up / returned) from the
  // reservations page. The list here is server-rendered, so refresh after
  // each mutation to reflect the new status.
  const { loadingAction, handleStatusChange, openRejectDialog, confirmDialogsProps } =
    useReservationActions();

  const handleStatusChangeAndRefresh = async (
    e: React.MouseEvent,
    reservation: Reservation,
    newStatus: StoreTargetStatus,
  ) => {
    await handleStatusChange(e, reservation, newStatus);
    router.refresh();
  };

  const handleRejectAndRefresh = async (reason: string | undefined) => {
    await confirmDialogsProps.handleReject(reason);
    router.refresh();
  };

  const handleConfirmAnywayAndRefresh = async () => {
    await confirmDialogsProps.handleConfirmAnyway();
    router.refresh();
  };

  // The switch opens each view's toolbar (the list's own line): the header
  // keeps only its title, for screen readers.
  return (
    <>
      <CardHeader className="sr-only">
        <CardTitle className="flex items-center gap-m text-body-l">
          <CalendarRange className="h-4 w-4" />
          {t("title")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {viewMode === "calendar" && storeId && calendarProduct ? (
          // The Calendrier fills its parent: a bounded box on this page.
          <div className="flex h-[32rem] flex-col sm:h-[36rem]">
            <ReservationsCalendarView
              products={[calendarProduct]}
              lockedProductId={productId}
              currency={currency}
              storeId={storeId}
              storeHasReservations
              returnTo={createDashboardReturnTo(
                `/dashboard/products/${productId}`,
                "resaView=month",
              )}
              toolbarStart={viewSwitch}
            />
          </div>
        ) : viewMode === "planning" ? (
          <ProductReservationsTimeline
            productId={productId}
            currency={currency}
            trackUnits={trackUnits}
            stockKind={stockKind}
            units={units}
            quantity={quantity}
            readOnly={readOnly}
            canCreate={canCreate}
            data={data}
            initialDate={initialDate}
            persistFilters={!readOnly}
            onOpenReservation={onOpenReservation}
            getReservationHref={getReservationHref}
            toolbarStart={viewSwitch}
            // On the product page it runs to the bottom of the screen; the
            // landing demo (read-only) keeps its own frame.
            fillViewport={!readOnly}
          />
        ) : (
          <>
            {viewSwitch ? <div className="mb-xl flex">{viewSwitch}</div> : null}
            {reservationsPage.items.length === 0 ? (
              <HomeEmptyState
                illustration="reservations"
                title={t("empty")}
                description={t("emptyDescription")}
              />
            ) : (
              <>
                <ReservationsCardView
                  reservations={reservationsPage.items}
                  currency={currency}
                  timezone={timezone}
                  loadingAction={loadingAction}
                  handleStatusChange={handleStatusChangeAndRefresh}
                  openRejectDialog={openRejectDialog}
                />
                <ReservationConfirmDialogs
                  {...confirmDialogsProps}
                  handleReject={handleRejectAndRefresh}
                  handleConfirmAnyway={handleConfirmAnywayAndRefresh}
                />
                {reservationsPage.total > reservationsPage.items.length && (
                  <p className="text-muted-foreground mt-l text-center text-body-s">
                    {t("viewAllHint", { total: reservationsPage.total })}{" "}
                    {/* The reservations page's Planning, on this product only */}
                    <Link
                      href={`/dashboard/reservations?view=planning&productIds=${productId}`}
                      className="underline"
                    >
                      {t("viewAllLink")}
                    </Link>
                  </p>
                )}
              </>
            )}
          </>
        )}
      </CardContent>
    </>
  );
};
