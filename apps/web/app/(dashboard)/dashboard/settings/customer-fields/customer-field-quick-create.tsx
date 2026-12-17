"use client";

import { ArrowLeft, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, DialogFooter, DialogPanel, Input, Label, Switch } from "@louez/ui";
import { CUSTOMER_FIELD_TARGET_MODES } from "@louez/types";
import { FieldError } from "@louez/ui/components/field";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import { getFieldError } from "@/hooks/form/form-context";

import { CustomerFieldOptionsInput } from "./customer-field-options-input";
import { CustomerFieldTargetPicker } from "./customer-field-target-picker";
import { CUSTOMER_FIELD_TYPE_ICONS } from "./customer-field-type-icon";
import { useCustomerFieldsBuilder } from "./customer-fields-builder-context";
import { DRAFT_FIELD_ID_PREFIX, DRAFT_LABEL_INPUT_ID } from "./customer-fields.constants";
import { showsTargetChoice } from "./util.customer-field-online";

/**
 * The second step of "Ajouter un champ", once a type is picked: only what a
 * field cannot do without (its name, its choices or its unit), whether the
 * customer is asked when booking (off to start with) and, if so, for which
 * bookings. « Créer » then opens the field's drawer on every other setting,
 * as prod let the owner configure it all before it went live.
 */
export const CustomerFieldQuickCreate = () => {
  const t = useTranslations("dashboard.settings.customerFields");
  const { draftForm: form, cancelDraft, setPickerOpen } = useCustomerFieldsBuilder();
  const fieldError = (errors: unknown[]) =>
    errors.length > 0 ? getFieldError(errors[0]) : undefined;

  return (
    <form.AppForm>
      <form.Form className="contents">
        <DialogPanel className="flex flex-col gap-xl">
          <form.Subscribe selector={(state) => state.values.type}>
            {(type) => {
              const TypeIcon = CUSTOMER_FIELD_TYPE_ICONS[type];
              return (
                <button
                  type="button"
                  onClick={cancelDraft}
                  className="text-muted-foreground hover:text-foreground -ms-xs inline-flex w-fit items-center gap-s corner-s px-xs text-body-s font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowLeft aria-hidden className="size-3.5" />
                  <TypeIcon aria-hidden className="size-3.5" />
                  {t(`dialog.types.${type}`)}
                </button>
              );
            }}
          </form.Subscribe>

          <form.Field name="label">
            {(field) => (
              <div className="grid gap-m">
                <Label htmlFor={DRAFT_LABEL_INPUT_ID}>{t("dialog.label")}</Label>
                <form.Subscribe selector={(state) => state.values.scope}>
                  {(scope) => (
                    <Input
                      id={DRAFT_LABEL_INPUT_ID}
                      autoFocus
                      maxLength={100}
                      value={field.state.value}
                      placeholder={t(
                        scope === "customer"
                          ? "dialog.labelPlaceholder"
                          : "dialog.labelPlaceholderItem",
                      )}
                      onChange={(event) => field.handleChange(event.target.value)}
                      onBlur={field.handleBlur}
                      aria-invalid={field.state.meta.errors.length > 0}
                    />
                  )}
                </form.Subscribe>
                <FieldError>{fieldError(field.state.meta.errors)}</FieldError>
              </div>
            )}
          </form.Field>

          <form.Subscribe selector={(state) => state.values.type}>
            {(type) =>
              type === "select" ? (
                <form.Field name="options">
                  {(field) => (
                    <div className="grid gap-m">
                      <Label htmlFor={`${DRAFT_FIELD_ID_PREFIX}-options`}>
                        {t("dialog.options")}
                      </Label>
                      <CustomerFieldOptionsInput
                        id={`${DRAFT_FIELD_ID_PREFIX}-options`}
                        value={field.state.value}
                        placeholder={t("dialog.optionsPlaceholder")}
                        invalid={field.state.meta.errors.length > 0}
                        onChange={field.handleChange}
                      />
                      <FieldError>{fieldError(field.state.meta.errors)}</FieldError>
                    </div>
                  )}
                </form.Field>
              ) : type === "number" ? (
                <form.Field name="unit">
                  {(field) => (
                    <div className="grid gap-m">
                      <Label htmlFor={`${DRAFT_FIELD_ID_PREFIX}-unit`}>{t("dialog.unit")}</Label>
                      <Input
                        id={`${DRAFT_FIELD_ID_PREFIX}-unit`}
                        maxLength={32}
                        value={field.state.value}
                        placeholder={t("dialog.unitPlaceholder")}
                        onChange={(event) => field.handleChange(event.target.value)}
                      />
                    </div>
                  )}
                </form.Field>
              ) : null
            }
          </form.Subscribe>

          {/* The one question that changes the booking: asked online or not.
              Required and the rest are set later, in the field's drawer. */}
          <form.Field name="collectMode">
            {(field) => (
              <div className="flex items-start justify-between gap-xl edge-t-s pt-xl">
                <div className="min-w-0 space-y-xxs">
                  <Label htmlFor={`${DRAFT_FIELD_ID_PREFIX}-ask`}>
                    {t("builder.quickCreate.ask")}
                  </Label>
                  <p className="text-muted-foreground text-body-s">
                    {t("builder.quickCreate.askHint")}
                  </p>
                </div>
                <Switch
                  id={`${DRAFT_FIELD_ID_PREFIX}-ask`}
                  checked={field.state.value !== "never"}
                  onCheckedChange={(checked) => field.handleChange(checked ? "optional" : "never")}
                />
              </div>
            )}
          </form.Field>
          {/* Which bookings it is for: all of them, or the products picked (by
              category or one by one). Per rented item it always matters; for
              the customer, once the checkout asks it. Under the switch, so
              turning it on unfolds below it instead of pushing it down. */}
          <form.Subscribe
            selector={(state) => ({
              scope: state.values.scope,
              collectMode: state.values.collectMode,
              targetMode: state.values.targetMode,
              targets: state.values.targets,
            })}
          >
            {({ scope, collectMode, targetMode, targets }) =>
              showsTargetChoice({ carriesItems: scope === "item", collectMode }) && (
                <div className="grid gap-m">
                  <Label>{t("online.target")}</Label>
                  <SegmentedControl
                    fullWidth
                    aria-label={t("online.target")}
                    value={targetMode}
                    onValueChange={(next) => form.setFieldValue("targetMode", next)}
                  >
                    {CUSTOMER_FIELD_TARGET_MODES.map((mode) => (
                      <SegmentedControlItem key={mode} value={mode}>
                        {t(`online.targetModes.${mode}`)}
                      </SegmentedControlItem>
                    ))}
                  </SegmentedControl>
                  {targetMode === "products" && (
                    <>
                      <CustomerFieldTargetPicker
                        id={`${DRAFT_FIELD_ID_PREFIX}-targets`}
                        value={targets}
                        onChange={(next) => form.setFieldValue("targets", next)}
                      />
                      {targets.length === 0 && (
                        <p className="text-warning-ink flex items-start gap-s text-body-s font-medium">
                          <TriangleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
                          {t("online.targetsNone")}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )
            }
          </form.Subscribe>

        </DialogPanel>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => setPickerOpen(false)}>
            {t("builder.inspector.cancel")}
          </Button>
          <form.SubscribeButton>{t("builder.quickCreate.create")}</form.SubscribeButton>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
};
