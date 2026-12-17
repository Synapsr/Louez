"use client";

import { useEffect } from "react";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";

import { useQuery } from "@tanstack/react-query";

import type { DashboardReservationEditContext } from "@louez/api/services";
import type { StoreSettings, TulipPublicMode } from "@louez/types";

import { getDateChangeRequests } from "@louez/validations";
import { orpc } from "@/lib/orpc/react";

import { EditReservationForm } from "./edit-reservation-form";
import type { EditReservationFormProps, StoreDeliveryInfo } from "./types";

// Development only: the insurance picked in « Nouvelle réservation »'s header
// (components/dev/new-reservation-scenario-picker.tsx) laid over the props.
// The condition is folded at build time, so none of it reaches production.
const EditReservationScenarioHost =
  process.env.NODE_ENV === "development"
    ? dynamic(() =>
        import("@/components/dev/edit-reservation-scenario-host").then(
          (loaded) => loaded.EditReservationScenarioHost,
        ),
      )
    : null;

interface EditReservationPageClientProps {
  reservationId: string;
  initialContext: DashboardReservationEditContext;
  currency: string;
  tulipInsuranceMode: TulipPublicMode;
  storeSettings: StoreSettings | null;
  storeDelivery: StoreDeliveryInfo | null;
}

export const EditReservationPageClient = ({
  reservationId,
  initialContext,
  currency,
  tulipInsuranceMode,
  storeSettings,
  storeDelivery,
}: EditReservationPageClientProps) => {
  const router = useRouter();
  const contextQuery = useQuery({
    ...orpc.dashboard.reservations.getEditContext.queryOptions({
      input: { reservationId },
    }),
    initialData: initialContext,
  });
  const context = contextQuery.data;

  useEffect(() => {
    if (!context.editable) {
      router.replace(`/dashboard/reservations/${reservationId}`);
    }
  }, [context.editable, reservationId, router]);

  if (!context.editable) {
    return null;
  }

  const { reservation } = context;
  // The form keeps a draft in local state, and Cache Components keeps that
  // state alive after the owner leaves the page. Remount on every server-side
  // change, so an item added last time never comes back with its temporary
  // "new-" id (saving it would replace the real item and drop its units).
  // The token the form sends back is the one of the reservation it shows.
  const formKey = [
    new Date(reservation.updatedAt).getTime(),
    reservation.editToken,
    ...reservation.items.map((item) => `${item.id}:${item.quantity}`),
  ].join("|");

  const formProps: EditReservationFormProps = {
    dateChangeRequest:
      getDateChangeRequests(context.activity).find((request) => request.status === "pending") ??
      null,
    reservation,
    availableProducts: context.availableProducts,
    existingReservations: context.existingReservations,
    currency,
    tulipInsuranceMode,
    storeSettings,
    storeDelivery,
    pricedAt: new Date(context.pricedAt),
  };
  const renderForm = (props: EditReservationFormProps, scenarioKey = "") => (
    <EditReservationForm key={`${formKey}|${scenarioKey}`} {...props} />
  );

  if (EditReservationScenarioHost) {
    return (
      <EditReservationScenarioHost props={formProps}>{renderForm}</EditReservationScenarioHost>
    );
  }
  return renderForm(formProps);
};
