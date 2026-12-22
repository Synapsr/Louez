import { customerSchema, type CustomerFieldIssue } from "@louez/validations";
import { z } from "zod";

import { apiError } from "../platform/errors";

/** The store's customers, as the dashboard writes them. */

/** A customer's whole record, as the customer form sends it. */
export const createCustomerInput = customerSchema;
export const createCustomerOutput = z.object({ customerId: z.string() });

const customerId = z.string().min(1).max(64);

/** The whole record: a blank field clears the column. Its notes are ignored, they save on their own. */
export const updateCustomerInput = z.object({ customerId, record: customerSchema });
export const updateCustomerNotesInput = z.object({ customerId, notes: z.string() });
export const deleteCustomerInput = z.object({ customerId });
export const customerWriteOutput = z.object({ ok: z.literal(true) });

/** The store's customer who already holds an e-mail, named as the list names them. */
export const customerEmailOwnerSchema = z.object({ id: z.string(), name: z.string() });
export type CustomerEmailOwner = z.infer<typeof customerEmailOwnerSchema>;

export const customerErrors = {
  notFound: (id: string) =>
    apiError("NOT_FOUND", "CUSTOMER_NOT_FOUND", {
      message: `This store has no customer ${id}.`,
      i18nKey: "errors.customerNotFound",
      details: { id },
    }),
  /** `details.emailOwner`: the form points at their record rather than at a bare refusal. */
  emailTaken: (emailOwner: CustomerEmailOwner) =>
    apiError("CONFLICT", "CUSTOMER_EMAIL_TAKEN", {
      message: "Another customer of this store already has this e-mail.",
      i18nKey: "errors.emailAlreadyExists",
      details: { emailOwner },
    }),
  /** `details.fieldIssues`: what is wrong with each custom field; empty for a Louez field. */
  fieldsInvalid: (fieldIssues: readonly CustomerFieldIssue[]) =>
    apiError("BAD_REQUEST", "CUSTOMER_FIELDS_INVALID", {
      message: "The store requires a detail this record lacks, or a custom field is invalid.",
      i18nKey: "errors.customFieldsInvalid",
      details: { fieldIssues },
    }),
  hasReservations: (id: string) =>
    apiError("CONFLICT", "CUSTOMER_HAS_RESERVATIONS", {
      message: "A customer with reservations cannot be deleted.",
      i18nKey: "errors.customerHasReservations",
      details: { id },
    }),
};
