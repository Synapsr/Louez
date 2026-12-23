import { z } from "zod";

type ValidationTranslator = (key: string) => string;

export function createManualReservationSchema(t: ValidationTranslator) {
  return z
    .object({
      customerId: z.string(),
      startDate: z.custom<Date | undefined>(
        (value) => value === undefined || value instanceof Date,
      ),
      endDate: z.custom<Date | undefined>((value) => value === undefined || value instanceof Date),
      internalNotes: z.string(),
      pickupDayUnbilled: z.boolean().nullable(),
    })
    .superRefine((data, ctx) => {
      if (data.customerId.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t("required"),
          path: ["customerId"],
        });
      }

      if (!data.startDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t("required"),
          path: ["startDate"],
        });
      }

      if (!data.endDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t("required"),
          path: ["endDate"],
        });
      } else if (data.startDate && data.endDate.getTime() <= data.startDate.getTime()) {
        // A period ends after it starts: equal dates are refused too.
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t("dateRange"),
          path: ["endDate"],
        });
      }
    });
}
