"use client";

import { type ReactNode, useMemo, useSyncExternalStore } from "react";

import type { NewReservationFormProps } from "@/app/(dashboard)/dashboard/reservations/new/types";

import {
  applyScenario,
  parseScenario,
  readScenarioSnapshot,
  serverScenarioSnapshot,
  subscribeScenario,
} from "./new-reservation-scenarios";

/**
 * Development only (new-reservation-form-boundary.tsx loads it behind
 * NODE_ENV): lays the state chosen in the page's header over the props the
 * server loaded, and hands them to the form with a key of that state, so the
 * form starts again whenever the state changes.
 */
export const NewReservationScenarioHost = ({
  props,
  children,
}: {
  props: NewReservationFormProps;
  children: (props: NewReservationFormProps, scenarioKey: string) => ReactNode;
}) => {
  const snapshot = useSyncExternalStore(
    subscribeScenario,
    readScenarioSnapshot,
    serverScenarioSnapshot,
  );
  const scenarioProps = useMemo(
    () => applyScenario(props, parseScenario(snapshot)),
    [props, snapshot],
  );
  return children(scenarioProps, snapshot);
};
