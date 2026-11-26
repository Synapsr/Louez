"use client";

import { useEffect, useTransition } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useStore } from "@tanstack/react-form";
import { useTranslations } from "next-intl";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
  toastManager,
} from "@louez/ui";
import type { CustomerFormLayoutItem } from "@louez/validations";

import { RootError } from "@/components/form/root-error";
import { useLeaveGuard } from "@/hooks/use-leave-guard";
import { trackOpenReplayEvent } from "@/lib/openreplay/client";
import { openReplayEvents } from "@/lib/openreplay/events";

import { CustomerFormEssentials } from "./customer-form-essentials";
import { CustomerFormFields } from "./customer-form-fields";
import type { CustomerFormOpenReplaySource } from "./customer-form.types";
import { useCustomerForm } from "./use-customer-form";
import { useCustomerFormGroups } from "./use-customer-form-groups";

interface CustomerFormProps {
  /** The customer form's layout, hidden items left out, both customer types. */
  items: CustomerFormLayoutItem[];
  /** Owners get a shortcut to the field editor. */
  canCustomize: boolean;
  openReplaySource?: CustomerFormOpenReplaySource;
}

/**
 * The new-customer page, in the counter's order: one readable column, the
 * essentials first, then everything else, all in view; on a phone its actions
 * stay at hand at the bottom.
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
  const { essentials, more } = useCustomerFormGroups(form, items);
  // Saved, the typed values are on their way to the record: nothing to ask.
  const isDirty = useStore(form.store, (state) => !state.isDefaultValue);
  const { guard, dialog: leaveDialog } = useLeaveGuard(isDirty && !isRedirecting);

  useEffect(() => {
    trackOpenReplayEvent(openReplayEvents.dashboardCustomerCreationStarted, {
      journey: "customer_creation",
      step: "started",
      source: openReplaySource,
    });
  }, [openReplaySource]);

  return (
    <form.AppForm>
      <form.Form className="space-y-4 sm:space-y-6" formName="customer-create">
        {/* A taken e-mail is told under its field. */}
        <RootError error={emailOwner ? null : rootError} />
        {leaveDialog}

        <Card>
          <CardHeader>
            <CardTitle>{t("form.fieldsTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-6">
            <CustomerFormEssentials
              form={form}
              groups={essentials}
              fieldIssues={fieldIssues}
              emailOwner={emailOwner}
            />
            {more.length > 0 && (
              <>
                <Separator />
                <CustomerFormFields form={form} items={more} fieldIssues={fieldIssues} />
              </>
            )}
            {canCustomize && (
              <Link
                href="/dashboard/settings/customer-fields"
                className="text-muted-foreground hover:text-foreground justify-self-start text-sm underline underline-offset-2"
              >
                {t("form.customizeFields")}
              </Link>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("form.internalNotes")}</CardTitle>
            <CardDescription>{t("form.internalNotesDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form.AppField name="notes">
              {(field) => <field.Textarea rows={4} placeholder={t("form.notesPlaceholder")} />}
            </form.AppField>
          </CardContent>
        </Card>

        {/* Phones keep the actions in reach: the bar runs down under the floating tab
            bar, its buttons just above it, and takes the page's bottom padding over. */}
        <div className="flex justify-end gap-3 max-md:sticky max-md:bottom-0 max-md:z-10 max-md:mb-[calc(-1*(var(--dashboard-tabbar-h,0px)+--spacing(2)))] max-md:border-t max-md:bg-background/95 max-md:pt-3 max-md:pb-[calc(var(--dashboard-tabbar-h,0px)+--spacing(3))] max-md:backdrop-blur max-sm:-mx-4 max-sm:px-4 sm:max-md:-mx-6 sm:max-md:px-6">
          <Button
            type="button"
            variant="outline"
            className="max-md:h-11 max-md:flex-1"
            onClick={() => guard(() => router.back())}
          >
            {tCommon("cancel")}
          </Button>
          <form.SubscribeButton className="max-md:h-11 max-md:flex-1" isPending={isRedirecting}>
            {t("form.createCustomer")}
          </form.SubscribeButton>
        </div>
      </form.Form>
    </form.AppForm>
  );
};
