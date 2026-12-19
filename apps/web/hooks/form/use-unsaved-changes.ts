import { type AnyFormApi, useStore } from "@tanstack/react-form";

/** Same value, compared by content: a setting put back as it was is no change. */
const sameValue = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true;
  if (typeof left !== "object" || typeof right !== "object" || !left || !right) return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) =>
    sameValue((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]),
  );
};

/** How many top-level values differ from the saved ones (the form's defaults). */
export const countChangedValues = (values: unknown, defaults: unknown): number => {
  if (!values || typeof values !== "object") return sameValue(values, defaults) ? 0 : 1;
  const saved = (defaults ?? {}) as Record<string, unknown>;
  return Object.entries(values as Record<string, unknown>).filter(
    ([key, value]) => !sameValue(value, saved[key]),
  ).length;
};

/**
 * The form's unsaved changes, against what is saved: TanStack's `isDirty`
 * stays true once anything was touched, even when it is put back, so a
 * switch turned off then on again kept the save bar up. Counted per
 * top-level value (one setting, one change), for the bar's "2 unsaved
 * changes".
 */
export const useUnsavedChanges = (form: AnyFormApi) => {
  const changeCount = useStore(form.store, (state) =>
    countChangedValues(state.values, form.options.defaultValues),
  );
  return { isDirty: changeCount > 0, changeCount };
};
