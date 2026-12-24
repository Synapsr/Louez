/**
 * Calendar module types
 *
 * This module provides type definitions for the calendar views,
 * including the timeline (Gantt-like) view optimized for rental businesses.
 */

import type { CalendarEntry } from "@louez/api/contracts/reservations";
import type { StockKind } from "@louez/types";

import type { TimelineReservation } from "@/components/dashboard/reservations-timeline/timeline-utils";

// =============================================================================
// Data Types
// =============================================================================

export type Reservation = CalendarEntry;

/**
 * A planning-timeline entry: one bar for a single (reservation, product) pair,
 * so a reservation covering several products lands on each product's own rows.
 */
export interface StoreTimelineReservation extends TimelineReservation {
  productId: string;
}

export interface ProductUnit {
  id: string;
  identifier: string;
}

export interface Product {
  id: string;
  name: string;
  quantity: number;
  images?: string[] | null;
  categoryId?: string | null;
  /** Unit-tracked products get one planning row per real unit */
  trackUnits?: boolean;
  stockKind: StockKind;
  /** Active units, empty for simple-quantity products */
  units?: ProductUnit[];
}
