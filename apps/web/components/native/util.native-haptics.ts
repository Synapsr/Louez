import type { HapticStyle } from "@/lib/native/protocol";

/**
 * The app's haptic vocabulary, read from the control a tap lands on, so no
 * component has to call it. Pure (DOM reads only), tested without the app.
 *
 * - `selection`: the light tick of a value changing (a switch, a checkbox, a
 *   toggle) or of a choice moving (a tab, a segment, a radio, a picker's
 *   option). Picking what is already chosen ticks nothing.
 * - `light`: the page's primary button, the one action a screen leads to.
 * - `warning`: the red button of a confirmation dialog (a deletion).
 * - `success` / `error` / `warning` from the toast a mutation ends with
 *   (`hapticForToast`).
 */

/** The red button of a confirmation dialog (a deletion, a cancellation). */
const DESTRUCTIVE_CONFIRM =
  '[role="alertdialog"] [data-variant="destructive"], [role="dialog"] [data-variant="destructive"]';
/** A value that flips at each tap. */
const TOGGLE_CONTROL =
  '[role="switch"], [role="checkbox"], [role="menuitemcheckbox"], [data-slot="toggle"], [data-slot="menu-checkbox-item"]';
/** One choice among several. */
const CHOICE_CONTROL =
  '[role="radio"], [role="tab"], [role="option"], [role="menuitemradio"], [data-slot="segmented-control-item"], [data-slot="tabs-tab"], [data-slot="select-item"], [data-slot="menu-radio-item"]';
/** The primary button (a link styled as one navigates: the page motion answers it). */
const PRIMARY_BUTTON = 'button[data-slot="button"][data-variant="default"]';

const CONTROL = [DESTRUCTIVE_CONFIRM, TOGGLE_CONTROL, CHOICE_CONTROL, PRIMARY_BUTTON].join(", ");

const DISABLED = ':disabled, [aria-disabled="true"], [data-disabled]';
/** A choice already made: tapping it again changes nothing. */
const CHOSEN =
  '[aria-selected="true"], [aria-checked="true"], [data-selected], [data-checked], [data-active]';

const CHOSEN_RADIO = '[role="radio"][aria-checked="true"], [role="radio"][data-checked]';

/** The control a tap on `target` acts on, if it plays a haptic. */
export function hapticControlOf(target: Element | null): HTMLElement | null {
  const control = target?.closest<HTMLElement>(CONTROL) ?? null;
  if (!control || control.matches(DISABLED)) return null;
  return control;
}

/** The haptic a tap on `control` (from `hapticControlOf`) plays, or none. */
export function hapticForControl(control: HTMLElement): HapticStyle | null {
  if (control.matches(DESTRUCTIVE_CONFIRM)) return "warning";
  if (control.matches(TOGGLE_CONTROL)) return "selection";
  if (control.matches(CHOICE_CONTROL)) {
    // A segment is a label around its radio: the radio says whether it is chosen.
    const chosen = control.matches(CHOSEN) || control.querySelector(CHOSEN_RADIO) !== null;
    return chosen ? null : "selection";
  }
  if (control.matches(PRIMARY_BUTTON)) return "light";
  return null;
}

/** The haptic of a toast that just showed, from its `data-type`. */
export function hapticForToast(type: string | null): HapticStyle | null {
  return type === "success" || type === "error" || type === "warning" ? type : null;
}
