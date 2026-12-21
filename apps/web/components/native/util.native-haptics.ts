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

/** A segment is a label around its radio: the radio says whether it is disabled or chosen. */
const SEGMENT = '[data-slot="segmented-control-item"]';
const NESTED_RADIO = '[role="radio"], input[type="radio"]';

/** The element that holds the state of `control`: itself, or a segment's radio. */
const stateOf = (control: HTMLElement): Element =>
  (control.matches(SEGMENT) ? control.querySelector(NESTED_RADIO) : null) ?? control;

/** A switch, a checkbox or a radio, whose state Base UI keeps in a hidden input next to it. */
const STATEFUL_CONTROL = `${TOGGLE_CONTROL}, ${CHOICE_CONTROL}`;
/** Base UI's hidden input, the one a label speaks for (`label.control`). */
const HIDDEN_INPUT = 'input[aria-hidden="true"]';

/**
 * The element a tap on `target` reaches: a tap on a label (its `for`, or
 * the label around the field) acts on its field, and Base UI's hidden input
 * stands for the visible control just before it, which holds the role and
 * the state.
 */
function reachedBy(target: Element): Element {
  let reached = target;
  if (!reached.closest(CONTROL)) reached = reached.closest("label")?.control ?? reached;
  if (reached.matches(HIDDEN_INPUT)) {
    const visible = reached.previousElementSibling;
    if (visible?.matches(STATEFUL_CONTROL)) return visible;
  }
  return reached;
}

/** The control a tap on `target` acts on, if it plays a haptic. */
export function hapticControlOf(target: Element | null): HTMLElement | null {
  const control = target ? reachedBy(target).closest<HTMLElement>(CONTROL) : null;
  if (!control || control.matches(DISABLED) || stateOf(control).matches(DISABLED)) return null;
  return control;
}

/** The haptic a tap on `control` (from `hapticControlOf`) plays, or none. */
export function hapticForControl(control: HTMLElement): HapticStyle | null {
  if (control.matches(DESTRUCTIVE_CONFIRM)) return "warning";
  if (control.matches(TOGGLE_CONTROL)) return "selection";
  if (control.matches(CHOICE_CONTROL)) return stateOf(control).matches(CHOSEN) ? null : "selection";
  if (control.matches(PRIMARY_BUTTON)) return "light";
  return null;
}

/** The haptic of a toast that just showed, from its `data-type`. */
export function hapticForToast(type: string | null): HapticStyle | null {
  return type === "success" || type === "error" || type === "warning" ? type : null;
}

/** A tap that just played a haptic: the control, and the element the finger was on. */
export interface PlayedTap {
  control: Element;
  target: Element;
}

/**
 * Whether a click on `control` is the same tap as `previous`, carried on: a
 * label forwards its click to its field, which sits inside it (a segment's
 * radio) or elsewhere (`for`). A tap on any other control is a new one.
 */
export function continuesTap(previous: PlayedTap, control: Element): boolean {
  const related = (a: Element, b: Element) => a === b || a.contains(b) || b.contains(a);
  if (related(previous.control, control)) return true;
  const field = previous.target.closest("label")?.control ?? null;
  return field !== null && related(field, control);
}
