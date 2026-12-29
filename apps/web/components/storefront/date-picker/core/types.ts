import type { BusinessHours, PricingMode } from "@louez/types";

import type { RentalPeriodValidation } from "@/lib/utils/util.rental-period";

/** A committed rental period: two instants (UTC), built in the store timezone. */
export interface RentalPeriodValue {
  start: Date;
  end: Date;
}

export type RentalPeriodField = "start" | "end";

export interface RentalDateCoreOptions {
  /** Instants (or ISO strings) the draft starts from; usually the committed period. */
  initialStart?: Date | string | null;
  initialEnd?: Date | string | null;
  initialField?: RentalPeriodField;
  pricingMode: PricingMode;
  minRentalMinutes: number;
  maxRentalMinutes?: number | null;
  businessHours?: BusinessHours;
  advanceNoticeMinutes?: number;
  /** Extra floor for the calendar, for callers that only know a minimum date. */
  minDate?: Date;
  timezone?: string;
  intervalMinutes?: number;
}

export interface RentalDateDraft {
  startDate?: Date;
  endDate?: Date;
  startTime: string;
  endTime: string;
  /** The end was filled by the default rule, not tapped: the next tap on or after the start sets it. */
  endIsAuto: boolean;
  activeField: RentalPeriodField | null;
}

/**
 * Why the calendar refuses a day, in the order the reasons are weighed: the
 * first rule that refuses it is the one given.
 */
export type DayRefusal =
  | { code: "past" }
  | { code: "advance_notice"; duration: string }
  | { code: "closure_period"; name: string }
  | { code: "store_closed" }
  | { code: "end_before_start" }
  | { code: "same_day_not_allowed" }
  /** The product's own availability, which only the caller knows. */
  | { code: "unavailable" };

/**
 * A tap on a refused day, and why, as it stood at the tap. `count` tells two
 * of them apart, the same day twice included.
 */
export interface RefusedTap {
  day: Date;
  refusal: DayRefusal;
  count: number;
}

export interface RentalDateCoreState extends RentalDateDraft {
  /** The field the next calendar tap fills, shown as the one being edited. */
  expectedField: RentalPeriodField | null;
  hasDates: boolean;
  isSameDay: boolean;
  minDate: Date;
  startTimeSlots: string[];
  endTimeSlots: string[];
  isDateDisabled: (date: Date) => boolean;
  /** Why the next tap cannot take `date`, the product's availability weighed last; null when it can. */
  getDayRefusal: (date: Date, isUnavailable?: (date: Date) => boolean) => DayRefusal | null;
  /**
   * A tap on a refused day: the draft stays as it is, and why the day is
   * refused is kept as it stands now. The product's availability, which the
   * shown months load, may be gone by the next render.
   */
  refuseDay: (day: Date, isUnavailable?: (date: Date) => boolean) => void;
  /** Ends the refused tap early, as browsing to another month does. */
  dismissRefusal: () => void;
  /**
   * The last refused tap, until the draft changes (a valid tap, a time, a
   * field, a clear) or it is dismissed.
   */
  refusedTap: RefusedTap | null;
  openField: (field: RentalPeriodField) => void;
  closeField: () => void;
  /** Range-calendar tap: first tap starts, next tap on or after the start ends. */
  selectDay: (day: Date) => void;
  selectStartDate: (day: Date) => void;
  selectEndDate: (day: Date) => void;
  selectDays: (startDay: Date, endDay: Date) => void;
  setStartTime: (time: string) => void;
  setEndTime: (time: string) => void;
  clear: () => void;
  /** The draft as instants, or null while a date is missing. */
  period: RentalPeriodValue | null;
  validation: RentalPeriodValidation;
  canSubmit: boolean;
  buildFinalRange: () => RentalPeriodValue | null;
}

export interface TimeRangeBuildOptions {
  startDate: Date;
  endDate: Date;
  startTime: string;
  endTime: string;
  timezone?: string;
}
