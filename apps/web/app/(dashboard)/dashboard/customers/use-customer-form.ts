"use client";

import { useState } from "react";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import {
  CUSTOMER_ACQUISITION_SOURCES,
  CUSTOMER_SOCIAL_NETWORKS,
  type CustomerFieldValues,
} from "@louez/types";
import {
  CUSTOMER_FIELD_ISSUE_CODES,
  type CustomerFieldIssueCode,
  type CustomerFormLayoutItem,
  isPlausibleBirthDate,
  isPossiblePhoneNumberInput,
} from "@louez/validations";
import { z } from "zod";

import { useAppForm } from "@/hooks/form/form";
import { apiErrorDetails, apiErrorText } from "@/lib/orpc/errors";
import { customersMutations } from "@/lib/queries/customers.queries";

import type {
  CustomerEmailOwner,
  CustomerFormCustomer,
  CustomerFormPrefill,
  CustomerFormSave,
  CustomerFormValues,
} from "./customer-form.types";
import { getCustomerFormDefaults, toCustomerInput } from "./util.customer-form";

interface UseCustomerFormParams {
  customer?: CustomerFormCustomer;
  initialCustomFields: CustomerFieldValues;
  prefill?: CustomerFormPrefill;
  /** The items the form shows, hidden ones already left out: they say which Louez fields the store requires. */
  items: readonly CustomerFormLayoutItem[];
  save: CustomerFormSave;
  /** Called once saved, with the customer's id (the new one for a creation). */
  onSaved: (customerId: string, values: CustomerFormValues) => void;
}

/** What a refused save says beside its message (packages/api `customerErrors`). */
const refusalDetails = z.object({
  emailOwner: z.object({ id: z.string(), name: z.string() }).optional(),
  fieldIssues: z
    .array(z.object({ definitionId: z.string(), code: z.enum(CUSTOMER_FIELD_ISSUE_CODES) }))
    .optional(),
});

/**
 * One form for every place a customer is typed in: the new-customer page,
 * the quick-create dialog and the record, which is its own form. Only where
 * it saves and what happens next differ.
 */
export const useCustomerForm = ({
  customer,
  initialCustomFields,
  prefill,
  items,
  save,
  onSaved,
}: UseCustomerFormParams) => {
  const tValidation = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const [rootError, setRootError] = useState<string | null>(null);
  const [fieldIssues, setFieldIssues] = useState<Record<string, CustomerFieldIssueCode>>({});
  const [emailOwner, setEmailOwner] = useState<CustomerEmailOwner | null>(null);

  const isRequired = (key: "birthDate" | "acquisitionSource") =>
    items.some((item) => item.kind === "builtin" && item.key === key && item.required);

  // The form holds strings, blank when empty; the server schema takes it from there.
  const schema = z
    .object({
      customerType: z.enum(["individual", "business"]),
      // Left blank, it is missing rather than invalid.
      email: z
        .string()
        .trim()
        .min(1, tValidation("required"))
        .pipe(z.email(tValidation("email"))),
      firstName: z.string().trim().min(1, tValidation("required")).max(255),
      lastName: z.string().trim().min(1, tValidation("required")).max(255),
      companyName: z.string().max(255),
      companyNumber: z.string().max(64),
      vatNumber: z.string().max(64),
      phone: z
        .string()
        .refine((value) => value === "" || isPossiblePhoneNumberInput(value), tValidation("phone")),
      address: z.string(),
      city: z.string(),
      postalCode: z.string(),
      country: z.string().refine((value) => value === "" || value.length === 2),
      birthDate: z
        .string()
        .refine((value) => value === "" || isPlausibleBirthDate(value), tValidation("date")),
      acquisitionSource: z.union([z.enum(CUSTOMER_ACQUISITION_SOURCES), z.literal("")]),
      acquisitionSourceDetail: z.string().max(255),
      socialLinks: z.partialRecord(z.enum(CUSTOMER_SOCIAL_NETWORKS), z.string().max(255)),
      notes: z.string(),
      customFields: z.record(z.string(), z.string()),
    })
    .superRefine((values, ctx) => {
      // A company number or VAT number belongs to a company: it needs its name.
      const hasCompanyIdentifier =
        values.companyNumber.trim() !== "" || values.vatNumber.trim() !== "";
      // « Ajouter une entreprise » ticked: the company needs its name.
      const needsCompanyName = hasCompanyIdentifier || values.customerType === "business";
      if (needsCompanyName && values.companyName.trim() === "") {
        ctx.addIssue({
          code: "custom",
          message: tValidation("companyNameRequired"),
          path: ["companyName"],
        });
      }
      if (isRequired("birthDate") && values.birthDate === "") {
        ctx.addIssue({ code: "custom", message: tValidation("required"), path: ["birthDate"] });
      }
      if (isRequired("acquisitionSource") && values.acquisitionSource === "") {
        ctx.addIssue({
          code: "custom",
          message: tValidation("required"),
          path: ["acquisitionSource"],
        });
      }
    });

  const create = useMutation(customersMutations.create());
  const update = useMutation(customersMutations.update());

  /** Saves where the form says to, and answers the customer's id. */
  const saveRecord = async (values: CustomerFormValues): Promise<string> => {
    const record = toCustomerInput(values);
    switch (save.kind) {
      case "create":
        return (await create.mutateAsync(record)).customerId;
      case "update":
        await update.mutateAsync({ customerId: save.customerId, record });
        return save.customerId;
    }
  };

  const form = useAppForm({
    defaultValues: getCustomerFormDefaults(customer, initialCustomFields, prefill),
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setRootError(null);
      setFieldIssues({});
      setEmailOwner(null);

      let customerId: string;
      try {
        customerId = await saveRecord(value);
      } catch (error) {
        const details = refusalDetails.safeParse(apiErrorDetails(error)).data;
        if (details?.fieldIssues) {
          setFieldIssues(
            Object.fromEntries(
              details.fieldIssues.map((issue) => [issue.definitionId, issue.code]),
            ),
          );
        }
        if (details?.emailOwner) setEmailOwner({ ...details.emailOwner, email: value.email });
        setRootError(
          apiErrorText(
            error,
            tErrors,
            save.kind === "create" ? "createCustomerError" : "updateCustomerError",
          ),
        );
        return;
      }
      onSaved(customerId, value);
    },
  });

  /** Starts over, e.g. when the dialog opens again with another search. */
  const reset = (nextPrefill?: CustomerFormPrefill) => {
    create.reset();
    update.reset();
    setRootError(null);
    setFieldIssues({});
    setEmailOwner(null);
    form.reset(getCustomerFormDefaults(customer, initialCustomFields, nextPrefill));
  };

  /**
   * `rootError` always says what went wrong; `emailOwner` lets a form show a
   * taken e-mail under its field, with a link to the record holding it.
   */
  return { form, rootError, fieldIssues, emailOwner, reset };
};

export type CustomerFormApi = ReturnType<typeof useCustomerForm>["form"];
