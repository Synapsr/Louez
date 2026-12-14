"use client";

import type { ReactNode } from "react";

import { useRouter } from "next/navigation";

import { useStore } from "@tanstack/react-form";
import { useTranslations } from "next-intl";

import type { CustomerFieldValues } from "@louez/types";
import { toastManager } from "@louez/ui";
import type { CustomerFormLayoutItem } from "@louez/validations";

import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { RootError } from "@/components/form/root-error";
import { useStoreHasPermission } from "@/contexts/store-context";

import { ReadingSection } from "../../reservations/[id]/reservation-reading-sections";
import { CustomerCustomFieldsHint } from "../customer-custom-fields-hint";
import { CustomerFormEssentials } from "../customer-form-essentials";
import { CustomerFormFields } from "../customer-form-fields";
import { useCustomerForm } from "../use-customer-form";
import { useCustomerFormGroups } from "../use-customer-form-groups";
import type { CustomerRecord } from "./customer-record.types";

interface CustomerRecordEditorProps {
  customer: CustomerRecord;
  /** The customer form's layout, hidden items left out, both customer types. */
  items: CustomerFormLayoutItem[];
  customFields: CustomerFieldValues;
  /** What sits under the notes in the side column: the reservation history. */
  aside?: ReactNode;
}

/**
 * The record is its own form: a customer is opened to fill in or correct
 * what is known of them, so every field is there to type in, no « Modifier »
 * first. « Informations » (names, contact, the company if any, then the rest in the
 * owner's layout, and the way to add the store's own fields) in the main
 * column; the notes on top of the side one, over `aside` (the history), as
 * they matter before anything else. A change brings up the save bar (Cancel, Save, ⌘S); leaving with
 * one unsaved asks first.
 */
export const CustomerRecordEditor = ({
  customer,
  items,
  customFields,
  aside,
}: CustomerRecordEditorProps) => {
  const t = useTranslations("dashboard.customers");
  const router = useRouter();
  const canCustomize = useStoreHasPermission("manage_settings");
  const { form, rootError, fieldIssues, emailOwner } = useCustomerForm({
    customer,
    initialCustomFields: customFields,
    items,
    save: { kind: "update", customerId: customer.id },
    onSaved: (_customerId, values) => {
      toastManager.add({ title: t("detail.sectionSaved"), type: "success" });
      // What was saved becomes the form's starting point: the bar goes away.
      form.reset(values);
      router.refresh();
    },
  });
  const { essentials, company, more } = useCustomerFormGroups(form, items);
  const isDirty = useStore(form.store, (state) => !state.isDefaultValue);
  const isSubmitting = useStore(form.store, (state) => state.isSubmitting);

  return (
    <form.AppForm>
      <form.Form
        className="flex flex-col gap-xxl @min-[64rem]/detail:grid @min-[64rem]/detail:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] @min-[64rem]/detail:items-start @min-[64rem]/detail:gap-x-[calc(var(--space-xxl)*4/3)]"
        formName="customer-edit"
      >
        <ReadingSection id="customer-info" title={t("detail.infoCard")}>
          <div className="space-y-xxl">
            {/* A taken e-mail is told under its field. */}
            <RootError error={emailOwner ? null : rootError} />
            <CustomerFormEssentials
              form={form}
              groups={essentials}
              company={company}
              fieldIssues={fieldIssues}
              customerId={customer.id}
              emailOwner={emailOwner}
            />
            <CustomerFormFields
              form={form}
              items={more}
              fieldIssues={fieldIssues}
              customerId={customer.id}
            />
            {/* The store's own fields: where to add them, in the form itself. */}
            {canCustomize && <CustomerCustomFieldsHint />}
          </div>
        </ReadingSection>

        <div className="flex min-w-0 flex-col gap-xxl">
          <ReadingSection id="customer-note" title={t("notes.title")}>
            <form.AppField name="notes">
              {(field) => <field.Textarea rows={3} placeholder={t("notes.placeholder")} />}
            </form.AppField>
          </ReadingSection>
          {aside}
        </div>

        <FloatingSaveBar
          isDirty={isDirty}
          isLoading={isSubmitting}
          onReset={() => form.reset()}
        />
      </form.Form>
    </form.AppForm>
  );
};
