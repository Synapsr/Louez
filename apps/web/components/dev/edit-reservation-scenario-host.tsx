"use client";

import { type ReactNode, useMemo, useSyncExternalStore } from "react";

import type { EditReservationFormProps } from "@/app/(dashboard)/dashboard/reservations/[id]/edit/types";

import {
  applyEditScenario,
  parseScenario,
  readScenarioSnapshot,
  serverScenarioSnapshot,
  subscribeScenario,
} from "./new-reservation-scenarios";

/**
 * Development only (edit-reservation-page-client.tsx loads it behind
 * NODE_ENV): lays the insurance chosen in « Nouvelle réservation »'s header
 * over the edit's props, and hands them to the form with a key of that
 * state, so the form starts again whenever it changes.
 */
export const EditReservationScenarioHost = ({
  props,
  children,
}: {
  props: EditReservationFormProps;
  children: (props: EditReservationFormProps, scenarioKey: string) => ReactNode;
}) => {
  const snapshot = useSyncExternalStore(
    subscribeScenario,
    readScenarioSnapshot,
    serverScenarioSnapshot,
  );
  const scenarioProps = useMemo(
    () => applyEditScenario(props, parseScenario(snapshot)),
    [props, snapshot],
  );
  return children(scenarioProps, snapshot);
};
