import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { db, reservations } from "@louez/db";
import type { ReservationBillingSnapshot } from "@louez/types";
import { INDIVIDUAL_BILLING } from "@louez/utils";
import {
  dashboardReservationAssignUnitsInputSchema,
  dashboardReservationCancelInputSchema,
  dashboardReservationCaptureDepositHoldInputSchema,
  dashboardReservationCreateDepositHoldInputSchema,
  dashboardReservationCreateManualReservationInputSchema,
  dashboardReservationDeletePaymentInputSchema,
  dashboardReservationGetAvailableUnitsInputSchema,
  dashboardReservationGetByIdInputSchema,
  dashboardReservationGetPaymentMethodInputSchema,
  dashboardReservationPollInputSchema,
  dashboardReservationPreviewManualTulipQuoteInputSchema,
  dashboardReservationGetEmailRenderContextInputSchema,
  dashboardReservationPreviewTulipQuoteInputSchema,
  dashboardReservationRecordDamageInputSchema,
  dashboardReservationRefundManualPaymentInputSchema,
  dashboardReservationRecordPaymentInputSchema,
  dashboardReservationReleaseDepositHoldInputSchema,
  dashboardReservationRequestPaymentInputSchema,
  dashboardReservationReturnDepositInputSchema,
  dashboardReservationSendAccessLinkInputSchema,
  dashboardReservationSendAccessLinkSmsInputSchema,
  dashboardReservationSendModificationEmailInputSchema,
  dashboardReservationSendReservationEmailInputSchema,
  dashboardReservationCalendarPeriodEntrySchema,
  dashboardReservationPlanningTimelineEntrySchema,
  dashboardReservationTimelinePeriodInputSchema,
  dashboardReservationUpdateBillingInputSchema,
  dashboardReservationUpdateNotesInputSchema,
  dashboardReservationUpdateReservationInputSchema,
  dashboardReservationUpdateStatusInputSchema,
  dashboardReservationsListInputSchema,
  reservationSignInputSchema,
  digitsOnly,
  isPlausibleVatNumber,
  isValidCompanyNumber,
  resolveCompanyNumberScheme,
} from "@louez/validations";

import { dashboardProcedure, requirePermission } from "../../procedures";
import {
  getDashboardReservationById,
  getDashboardReservationEditContext,
  getDashboardReservationsList,
  getReservationsForCalendarPeriod,
  getReservationPollData,
  getStorePlanningTimeline,
  signReservationAsAdmin,
} from "../../services";
import { toORPCError } from "../../utils/orpc-error";

function toDate(value: string | Date | undefined): Date | undefined {
  if (!value) return undefined;
  return value instanceof Date ? value : new Date(value);
}

function toOptionalPeriod(payload?: {
  previousStartDate?: string | Date;
  previousEndDate?: string | Date;
}) {
  const startDate = toDate(payload?.previousStartDate);
  const endDate = toDate(payload?.previousEndDate);
  if (!startDate || !endDate) return undefined;
  return { startDate, endDate };
}

const poll = dashboardProcedure
  .input(dashboardReservationPollInputSchema)
  .handler(async ({ context }) => {
    try {
      return await getReservationPollData({
        storeId: context.store.id,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const list = dashboardProcedure
  .input(dashboardReservationsListInputSchema)
  .handler(async ({ context, input }) => {
    try {
      return await getDashboardReservationsList({
        storeId: context.store.id,
        status: input.status,
        period: input.period,
        operation: input.operation,
        paymentMethod: input.paymentMethod,
        limit: input.limit ?? 100,
        search: input.search,
        sort: input.sort,
        sortDirection: input.sortDirection,
        page: input.page,
        pageSize: input.pageSize,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const calendarPeriod = dashboardProcedure
  .input(dashboardReservationTimelinePeriodInputSchema)
  .output(z.array(dashboardReservationCalendarPeriodEntrySchema))
  .handler(async ({ context, input }) => {
    if (input.storeId !== context.store.id) {
      throw new ORPCError("FORBIDDEN", { message: "errors.unauthorized" });
    }

    try {
      return await getReservationsForCalendarPeriod({
        storeId: context.store.id,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const planningTimeline = dashboardProcedure
  .input(dashboardReservationTimelinePeriodInputSchema)
  .output(z.array(dashboardReservationPlanningTimelineEntrySchema))
  .handler(async ({ context, input }) => {
    if (input.storeId !== context.store.id) {
      throw new ORPCError("FORBIDDEN", { message: "errors.unauthorized" });
    }

    try {
      return await getStorePlanningTimeline({
        storeId: context.store.id,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const getById = dashboardProcedure
  .input(dashboardReservationGetByIdInputSchema)
  .handler(async ({ context, input }) => {
    try {
      return await getDashboardReservationById({
        reservationId: input.reservationId,
        storeId: context.store.id,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const getEditContext = dashboardProcedure
  .input(dashboardReservationGetByIdInputSchema)
  .handler(async ({ context, input }) => {
    try {
      return await getDashboardReservationEditContext({
        reservationId: input.reservationId,
        storeId: context.store.id,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const getPaymentMethod = dashboardProcedure
  .input(dashboardReservationGetPaymentMethodInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.getReservationPaymentMethod;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.getReservationPaymentMethod not provided",
        });
      }
      return await fn(input.reservationId);
    } catch (error) {
      throw toORPCError(error);
    }
  });

const getAvailableUnitsForItem = dashboardProcedure
  .input(dashboardReservationGetAvailableUnitsInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.getAvailableUnitsForReservationItem;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.getAvailableUnitsForReservationItem not provided",
        });
      }
      const result = await fn(input.reservationItemId);
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return { units: result.units || [], assigned: result.assigned || [] };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const createManualReservation = requirePermission("write")
  .input(dashboardReservationCreateManualReservationInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.createManualReservation;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.createManualReservation not provided",
        });
      }

      const payload = input.payload;
      const result = await fn({
        ...payload,
        startDate: toDate(payload.startDate)!,
        endDate: payload.endDate ? (toDate(payload.endDate) ?? null) : null,
        productionStartDate: payload.productionStartDate
          ? toDate(payload.productionStartDate)
          : undefined,
        productionEndDate: payload.productionEndDate
          ? toDate(payload.productionEndDate)
          : undefined,
      });
      if (result.error === "errors.insufficientCapacity") {
        return {
          error: result.error,
          shortfalls: result.shortfalls || [],
        };
      }
      if (result.error === "errors.invalidUnits" && result.unitConflict) {
        return {
          error: result.error,
          unitConflict: result.unitConflict,
        };
      }
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const updateReservation = requirePermission("write")
  .input(dashboardReservationUpdateReservationInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.updateReservation;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.updateReservation not provided",
        });
      }

      const payload = input.payload;
      const result = await fn(input.reservationId, {
        ...payload,
        startDate: toDate(payload.startDate),
        endDate: toDate(payload.endDate),
      });

      if ("error" in result && result.error) {
        return {
          success: false as const,
          error: result.error,
          ...("bufferConflict" in result && result.bufferConflict
            ? { bufferConflict: result.bufferConflict }
            : {}),
          ...("failedUnitIds" in result && result.failedUnitIds
            ? { failedUnitIds: result.failedUnitIds }
            : {}),
          ...("conflicts" in result && result.conflicts ? { conflicts: result.conflicts } : {}),
          ...("reservationItemId" in result && result.reservationItemId
            ? { reservationItemId: result.reservationItemId }
            : {}),
          ...("assignedCount" in result && result.assignedCount
            ? { assignedCount: result.assignedCount }
            : {}),
        };
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const previewTulipQuote = requirePermission("write")
  .input(dashboardReservationPreviewTulipQuoteInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.previewReservationTulipQuote;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.previewReservationTulipQuote not provided",
        });
      }

      const payload = input.payload;
      return await fn(input.reservationId, {
        ...payload,
        startDate: toDate(payload.startDate)!,
        endDate: toDate(payload.endDate)!,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const previewManualTulipQuote = requirePermission("write")
  .input(dashboardReservationPreviewManualTulipQuoteInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.previewManualTulipQuote;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.previewManualTulipQuote not provided",
        });
      }

      const payload = input.payload;
      return await fn({
        ...payload,
        startDate: toDate(payload.startDate)!,
        endDate: toDate(payload.endDate)!,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const updateNotes = requirePermission("write")
  .input(dashboardReservationUpdateNotesInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const updatedAt = new Date();
      const result = await db
        .update(reservations)
        .set({ internalNotes: input.notes, updatedAt })
        .where(
          and(eq(reservations.id, input.reservationId), eq(reservations.storeId, context.store.id)),
        );

      // Drizzle update() return type varies; existence is validated by follow-up read in UI invalidation.
      void result;
      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

/**
 * Rewrites who a reservation is billed to. Only the billing identity moves;
 * the customer profile is untouched, as it is a default for the next
 * checkout rather than a record of this reservation.
 */
const updateBilling = requirePermission("write")
  .input(dashboardReservationUpdateBillingInputSchema)
  .output(
    z.object({
      success: z.literal(true),
      billingSnapshot: z.object({
        customerType: z.enum(["individual", "business"]),
        companyName: z.string().nullable(),
        companyNumber: z.string().nullable(),
        companyNumberScheme: z.enum(["fr_siren", "be_bce"]).nullable(),
        vatNumber: z.string().nullable(),
      }),
    }),
  )
  .handler(async ({ context, input }) => {
    try {
      const reservation = await db.query.reservations.findFirst({
        columns: { id: true },
        where: and(
          eq(reservations.id, input.reservationId),
          eq(reservations.storeId, context.store.id),
        ),
        with: { customer: { columns: { country: true } } },
      });
      if (!reservation) {
        throw new ORPCError("NOT_FOUND", { message: "errors.reservationNotFound" });
      }

      let billingSnapshot: ReservationBillingSnapshot = INDIVIDUAL_BILLING;
      if (input.customerType === "business") {
        if (!input.companyName) {
          throw new ORPCError("BAD_REQUEST", { message: "errors.companyNameRequired" });
        }
        const country = reservation.customer.country || "FR";
        if (input.companyNumber && !isValidCompanyNumber(country, input.companyNumber)) {
          throw new ORPCError("BAD_REQUEST", { message: "errors.invalidCompanyNumber" });
        }
        const vatNumber = input.vatNumber.replace(/\s/g, "").toUpperCase();
        if (!isPlausibleVatNumber(country, vatNumber)) {
          throw new ORPCError("BAD_REQUEST", { message: "errors.invalidVatNumber" });
        }
        const scheme = resolveCompanyNumberScheme(country);
        const companyNumber = input.companyNumber
          ? scheme
            ? digitsOnly(input.companyNumber)
            : input.companyNumber
          : null;
        billingSnapshot = {
          customerType: "business",
          companyName: input.companyName,
          companyNumber,
          companyNumberScheme: companyNumber ? scheme : null,
          vatNumber: vatNumber || null,
        };
      }

      await db
        .update(reservations)
        .set({ billingSnapshot, updatedAt: new Date() })
        .where(
          and(eq(reservations.id, input.reservationId), eq(reservations.storeId, context.store.id)),
        );

      return { success: true as const, billingSnapshot };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const updateStatus = requirePermission("write")
  .input(dashboardReservationUpdateStatusInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.updateReservationStatus;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.updateReservationStatus not provided",
        });
      }
      const result = await fn(input.reservationId, input.status, input.rejectionReason);
      if ("error" in result && result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const cancel = requirePermission("write")
  .input(dashboardReservationCancelInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.cancelReservation;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.cancelReservation not provided",
        });
      }
      const result = await fn(input.reservationId);
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", {
          message: result.error,
          data: result.errorDetails ? { details: result.errorDetails } : undefined,
        });
      }
      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const recordPayment = requirePermission("write")
  .input(dashboardReservationRecordPaymentInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.recordPayment;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.recordPayment not provided",
        });
      }
      const result = await fn(input.reservationId, {
        ...input.payload,
        paidAt: toDate(input.payload.paidAt),
      });
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const refundManualPayment = requirePermission("write")
  .input(dashboardReservationRefundManualPaymentInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.refundManualPayment;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.refundManualPayment not provided",
        });
      }
      const result = await fn(input.reservationId, input.payload);
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const deletePayment = requirePermission("write")
  .input(dashboardReservationDeletePaymentInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.deletePayment;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.deletePayment not provided",
        });
      }
      const result = await fn(input.paymentId);
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const returnDeposit = requirePermission("write")
  .input(dashboardReservationReturnDepositInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.returnDeposit;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.returnDeposit not provided",
        });
      }
      const result = await fn(input.reservationId, input.payload);
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const recordDamage = requirePermission("write")
  .input(dashboardReservationRecordDamageInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.recordDamage;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.recordDamage not provided",
        });
      }
      const result = await fn(input.reservationId, input.payload);
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const createDepositHold = requirePermission("write")
  .input(dashboardReservationCreateDepositHoldInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.createDepositHold;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.createDepositHold not provided",
        });
      }
      const result = await fn(input.reservationId);
      if ("error" in result && result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error as string });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const captureDepositHold = requirePermission("write")
  .input(dashboardReservationCaptureDepositHoldInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.captureDepositHold;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.captureDepositHold not provided",
        });
      }
      const result = await fn(input.reservationId, input.payload);
      if ("error" in result && result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error as string });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const releaseDepositHold = requirePermission("write")
  .input(dashboardReservationReleaseDepositHoldInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.releaseDepositHold;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.releaseDepositHold not provided",
        });
      }
      const result = await fn(input.reservationId);
      if ("error" in result && result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error as string });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const assignUnitsToItem = requirePermission("write")
  .input(dashboardReservationAssignUnitsInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.assignUnitsToReservationItem;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.assignUnitsToReservationItem not provided",
        });
      }
      const result = await fn(input.reservationItemId, input.unitIds, {
        overrideTurnoverBuffer: input.overrideTurnoverBuffer,
      });
      if (result.error) {
        return {
          success: false as const,
          error: result.error,
          ...(result.bufferConflict ? { bufferConflict: result.bufferConflict } : {}),
          ...(result.failedUnitIds ? { failedUnitIds: result.failedUnitIds } : {}),
        };
      }
      return {
        success: true as const,
        ...(result.warnings ? { warnings: result.warnings } : {}),
      };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const sendReservationEmail = requirePermission("write")
  .input(dashboardReservationSendReservationEmailInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.sendReservationEmail;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.sendReservationEmail not provided",
        });
      }
      const result = await fn(input.reservationId, input.payload);
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const emailContentOverrideSchema = z
  .object({
    subject: z.string().optional(),
    greeting: z.string().optional(),
    message: z.string().optional(),
    signature: z.string().optional(),
  })
  .optional();

// Everything the browser needs to render the manual reservation emails
// locally (live preview). Unknown keys are stripped, so loose JSON columns
// (emailSettings) never leak past the fields composition actually reads.
const getEmailRenderContextOutputSchema = z.object({
  store: z.object({
    name: z.string(),
    email: z.string().nullish(),
    phone: z.string().nullish(),
    address: z.string().nullish(),
    theme: z
      .object({
        mode: z.enum(["light", "dark"]).optional(),
        primaryColor: z.string().optional(),
      })
      .nullish(),
    settings: z
      .object({
        currency: z.string().optional(),
        country: z.string().optional(),
        timezone: z.string().optional(),
      })
      .nullish(),
    emailSettings: z
      .object({
        pickupReminderContent: emailContentOverrideSchema,
        returnReminderContent: emailContentOverrideSchema,
      })
      .nullish(),
  }),
  customer: z.object({
    firstName: z.string().nullable().optional(),
    lastName: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
  }),
  reservation: z.object({
    id: z.string(),
    number: z.string(),
    startDate: z.string(),
    endDate: z.string().nullable(),
    totalAmount: z.string(),
    depositAmount: z.string(),
    items: z.array(
      z.object({
        name: z.string(),
        quantity: z.number(),
        totalPrice: z.string(),
      }),
    ),
  }),
  reservationUrl: z.string(),
  logoUrl: z.string().nullable(),
  showPaymentCta: z.boolean(),
});

const getEmailRenderContext = requirePermission("write")
  .input(dashboardReservationGetEmailRenderContextInputSchema)
  .output(getEmailRenderContextOutputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.getManualEmailRenderContext;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.getManualEmailRenderContext not provided",
        });
      }
      const result = await fn(input.reservationId);
      if ("error" in result) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const sendModificationEmail = requirePermission("write")
  .input(dashboardReservationSendModificationEmailInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.sendReservationModificationEmail;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.sendReservationModificationEmail not provided",
        });
      }
      const result = await fn(input.reservationId, {
        previousPeriod: toOptionalPeriod(input.payload),
      });
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const sendAccessLink = requirePermission("write")
  .input(dashboardReservationSendAccessLinkInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.sendAccessLink;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.sendAccessLink not provided",
        });
      }
      const result = await fn(input.reservationId, input.payload);
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const sendAccessLinkBySms = requirePermission("write")
  .input(dashboardReservationSendAccessLinkSmsInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.sendAccessLinkBySms;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.sendAccessLinkBySms not provided",
        });
      }
      const result = await fn(input.reservationId);
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const requestPayment = requirePermission("write")
  .input(dashboardReservationRequestPaymentInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardReservationActions?.requestPayment;
      if (!fn) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "dashboardReservationActions.requestPayment not provided",
        });
      }
      const result = await fn(input.reservationId, input.payload);
      if (result.error) {
        throw new ORPCError("BAD_REQUEST", { message: result.error });
      }
      return { success: true as const, paymentUrl: result.paymentUrl || null };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const sign = dashboardProcedure
  .input(reservationSignInputSchema)
  .handler(async ({ context, input }) => {
    try {
      return await signReservationAsAdmin({
        reservationId: input.reservationId,
        storeId: context.store.id,
        headers: context.headers,
        regenerateContract: context.regenerateContract,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

export const dashboardReservationsRouter = {
  poll,
  list,
  calendarPeriod,
  planningTimeline,
  getById,
  getEditContext,
  getPaymentMethod,
  getAvailableUnitsForItem,
  createManualReservation,
  updateReservation,
  previewTulipQuote,
  previewManualTulipQuote,
  updateNotes,
  updateBilling,
  updateStatus,
  cancel,
  recordPayment,
  refundManualPayment,
  deletePayment,
  returnDeposit,
  recordDamage,
  createDepositHold,
  captureDepositHold,
  releaseDepositHold,
  assignUnitsToItem,
  sendReservationEmail,
  getEmailRenderContext,
  sendModificationEmail,
  sendAccessLink,
  sendAccessLinkBySms,
  requestPayment,
  sign,
};
