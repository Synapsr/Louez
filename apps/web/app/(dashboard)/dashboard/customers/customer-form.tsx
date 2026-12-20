"use client";

import { useEffect, useTransition } from "react";

import { useRouter } from "next/navigation";

import { useStore } from "@tanstack/react-form";
import { useTranslations } from "next-intl";

import { Button, toastManager } from "@louez/ui";
import { ActionBar, ActionBarActions } from "@louez/ui/components/action-bar";
import { cn } from "@louez/utils";
import type { CustomerFormLayoutItem } from "@louez/validations";

import { RootError } from "@/components/form/root-error";
import { useLeaveGuard } from "@/hooks/use-leave-guard";
import { useTextEntryFocus } from "@/hooks/use-text-entry-focus";
import { trackOpenReplayEvent } from "@/lib/openreplay/client";
import { openReplayEvents } from "@/lib/openreplay/events";

import { ReadingSection } from "../reservations/[id]/reservation-reading-sections";
import { CustomerCustomFieldsHint } from "./customer-custom-fields-hint";
import { CustomerFormFields } from "./customer-form-fields";
import type { CustomerFormOpenReplaySource } from "./customer-form.types";
import { useCustomerForm } from "./use-customer-form";
import { useCustomerFormEntries } from "./use-customer-form-entries";

interface CustomerFormProps {
  /** The customer form's layout, hidden items left out, both customer types. */
  items: CustomerFormLayoutItem[];
  /** Owners get a shortcut to the field editor. */
  canCustomize: boolean;
  openReplaySource?: CustomerFormOpenReplaySource;
}

/**
 * The new-customer page: one readable column, the fields in the owner's
 * layout order (Settings → Fiche client), all in view; on a phone its
 * actions stay at hand at the bottom.
 */
export const CustomerForm = ({
  items,
  canCustomize,
  openReplaySource = "direct",
}: CustomerFormProps) => {
  const router = useRouter();
  const t = useTranslations("dashboard.customers");
  const tCommon = useTranslations("common");
  // The way to the new record: the button stays pending until it has loaded,
  // so a second click cannot create the customer twice.
  const [isRedirecting, startRedirect] = useTransition();
  const { form, rootError, fieldIssues, emailOwner } = useCustomerForm({
    initialCustomFields: {},
    items,
    save: { kind: "create" },
    onSaved: (customerId) => {
      trackOpenReplayEvent(openReplayEvents.dashboardCustomerCreationCompleted, {
        journey: "customer_creation",
        step: "completed",
        source: openReplaySource,
      });
      toastManager.add({ title: t("customerCreated"), type: "success" });
      startRedirect(() => router.push(`/dashboard/customers/${customerId}`));
    },
  });
  const entries = useCustomerFormEntries(form, items);
  // Saved, the typed values are on their way to the record: nothing to ask.
  const isDirty = useStore(form.store, (state) => !state.isDefaultValue);
  const { guard, dialog: leaveDialog } = useLeaveGuard(isDirty && !isRedirecting);
  // A phone's keyboard is up: the bar would float over the page above it.
  const { typing, focusHandlers } = useTextEntryFocus();

  useEffect(() => {
    trackOpenReplayEvent(openReplayEvents.dashboardCustomerCreationStarted, {
      journey: "customer_creation",
      step: "started",
      source: openReplaySource,
    });
  }, [openReplaySource]);

  return (
    <form.AppForm>
      <form.Form className="flex flex-col gap-xxl" formName="customer-create" {...focusHandlers}>
        {/* A taken e-mail is told under its field. */}
        <RootError error={emailOwner ? null : rootError} />
        {leaveDialog}

        <ReadingSection id="customer-info" title={t("form.fieldsTitle")}>
          <div className="space-y-xxl">
            <CustomerFormFields
              form={form}
              entries={entries}
              fieldIssues={fieldIssues}
              emailOwner={emailOwner}
            />
            {/* The store's own fields: where to add them, in the form itself. */}
            {canCustomize && <CustomerCustomFieldsHint />}
          </div>
        </ReadingSection>

        <ReadingSection id="customer-note" title={t("form.internalNotes")}>
          <div className="space-y-m">
            <p className="text-muted-foreground text-body-m">
              {t("form.internalNotesDescription")}
            </p>
            <form.AppField name="notes">
              {(field) => <field.Textarea rows={4} placeholder={t("form.notesPlaceholder")} />}
            </form.AppField>
          </div>
        </ReadingSection>

        {/* Phones keep the actions in reach: the bar runs down under the floating tab
            bar, its buttons just above it, and takes the page's bottom padding over.
            From `md` up it drops back into the flow as the form's last row, as it
            does on a touch screen while a field is typed in (its keyboard up). In
            the app (styles/native-app.css) it is not lifted above the tab bar again. */}
        <ActionBar
          placement="sticky"
          data-under-tab-bar
          className={cn(
            "z-10 -mx-(--dashboard-gutter) mb-[calc(-1*(var(--dashboard-tabbar-h,0px)+--spacing(2)))] bg-background/95 pb-[calc(var(--dashboard-tabbar-h,0px)+--spacing(3))] backdrop-blur md:static md:mx-zero md:mb-zero md:edge-none md:bg-transparent md:p-zero md:backdrop-blur-none",
            typing && "pointer-coarse:static",
          )}
        >
          <ActionBarActions className="gap-l">
            <Button
              type="button"
              variant="outline"
              touch
              className="max-md:flex-1"
              onClick={() => guard(() => router.back())}
            >
              {tCommon("cancel")}
            </Button>
            <form.SubscribeButton touch className="max-md:flex-1" isPending={isRedirecting}>
              {t("form.createCustomer")}
            </form.SubscribeButton>
          </ActionBarActions>
        </ActionBar>
      </form.Form>
    </form.AppForm>
  );
};
