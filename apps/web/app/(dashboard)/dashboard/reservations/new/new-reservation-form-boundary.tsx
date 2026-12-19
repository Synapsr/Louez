"use client";

import { useState } from "react";

import dynamic from "next/dynamic";

import { NewReservationForm } from "./new-reservation-form";
import type { NewReservationFormProps } from "./types";

// Development only: the state picked in the page's header
// (components/dev/new-reservation-scenario-picker.tsx) laid over the props.
// The condition is folded at build time, so none of it reaches production.
const NewReservationScenarioHost =
  process.env.NODE_ENV === "development"
    ? dynamic(() =>
        import("@/components/dev/new-reservation-scenario-host").then(
          (loaded) => loaded.NewReservationScenarioHost,
        ),
      )
    : null;

export const NewReservationFormBoundary = (props: NewReservationFormProps) => {
  const [draftVersion, setDraftVersion] = useState(0);
  const renderForm = (formProps: NewReservationFormProps, scenarioKey = "") => (
    <NewReservationForm
      {...formProps}
      key={`${scenarioKey}:${draftVersion}`}
      onReservationCreated={() => setDraftVersion((version) => version + 1)}
    />
  );

  if (NewReservationScenarioHost) {
    return <NewReservationScenarioHost props={props}>{renderForm}</NewReservationScenarioHost>;
  }
  return renderForm(props);
};
