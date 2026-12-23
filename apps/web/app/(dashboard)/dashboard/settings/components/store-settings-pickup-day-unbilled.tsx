"use client";

import { useStore } from "@tanstack/react-form";
import { useTranslations } from "next-intl";

import type { PickupDayUnbilledRule } from "@louez/types";

import { FieldError } from "@louez/ui/components/field";
import { generateTimeSlots } from "@louez/utils";

import { getFieldError } from "@/hooks/form/form-context";

import { TimeSlotInput } from "../hours/time-slot-input";
import { pickupDayUnbilledExampleTime } from "./util.pickup-day-unbilled-example";

const TIME_SLOTS = generateTimeSlots("00:00", "23:30", 30);

/** The field's first error, for `FieldError` (which renders nothing without one). */
const firstError = (errors: unknown[]) => (errors.length > 0 ? getFieldError(errors[0]) : null);

/** The part of the reservation rules form this section reads. */
interface PickupDayUnbilledFormState {
  values: { pickupDayUnbilled: PickupDayUnbilledRule };
}

/**
 * "Unbilled evening pickup": a pickup from the cutoff time on is not billed
 * that day. The time shows once the rule is on, with an example worked out
 * from it.
 */
export const StoreSettingsPickupDayUnbilled = ({ form }: { form: any }) => {
  const t = useTranslations("dashboard.settings.reservationSettings");
  const enabled = useStore(
    form.store,
    (state) => (state as PickupDayUnbilledFormState).values.pickupDayUnbilled.enabled,
  );
  const cutoffTime = useStore(
    form.store,
    (state) => (state as PickupDayUnbilledFormState).values.pickupDayUnbilled.cutoffTime,
  );
  const exampleTime = pickupDayUnbilledExampleTime(cutoffTime);

  return (
    <form.AppField name="pickupDayUnbilled.enabled">
      {(field: any) => (
        <field.Switch
          variant="row"
          label={t("pickupDayUnbilled")}
          description={t("pickupDayUnbilledDescription")}
        >
          {enabled ? (
            <form.Field name="pickupDayUnbilled.cutoffTime">
              {(cutoffField: any) => (
                <div className="animate-in fade-in-0 slide-in-from-top-2 min-w-0 space-y-s duration-200">
                  <p className="text-body-m font-medium">{t("pickupDayUnbilledCutoff")}</p>
                  <TimeSlotInput
                    value={cutoffField.state.value}
                    onChange={cutoffField.handleChange}
                    slots={TIME_SLOTS}
                    aria-label={t("pickupDayUnbilledCutoff")}
                    className="w-32"
                  />
                  <FieldError>{firstError(cutoffField.state.meta.errors)}</FieldError>
                  {exampleTime ? (
                    <p className="text-muted-foreground max-w-prose text-body-m">
                      {t("pickupDayUnbilledExample", { time: exampleTime })}
                    </p>
                  ) : null}
                </div>
              )}
            </form.Field>
          ) : null}
        </field.Switch>
      )}
    </form.AppField>
  );
};
