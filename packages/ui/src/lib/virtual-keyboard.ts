/** What a bottom drawer knows of the phone's keyboard: the focus and the visible area. */
export interface VirtualKeyboardState {
  /** The drawer lays out for a keyboard: everything scrolls, its footer included. */
  open: boolean;
  /** The tallest visible area seen at this width: the screen with no keyboard. */
  tallest: number;
  width: number;
  /** The visible area shrank under the focused field: the keyboard came up. */
  raised: boolean;
  /** The keyboard went away with the field still focused. */
  dismissed: boolean;
}

export const INITIAL_VIRTUAL_KEYBOARD: VirtualKeyboardState = {
  open: false,
  tallest: 0,
  width: 0,
  raised: false,
  dismissed: false,
};

/** Under this share of the tallest visible area, a keyboard covers the rest. */
const KEYBOARD_SHARE = 0.8;

/**
 * A text field focused on a phone brings up the keyboard: the drawer lays out
 * for it at once, before the keyboard slides in. Android's back key (or the
 * keyboard's own hide key) puts the keyboard away and leaves the field
 * focused: the visible area grows back to its full height, and the drawer
 * goes back to its layout without a keyboard, its buttons in view again,
 * until the keyboard comes back.
 */
export function nextVirtualKeyboard(
  state: VirtualKeyboardState,
  viewport: { textEntryFocused: boolean; height: number; width: number },
): VirtualKeyboardState {
  const { textEntryFocused, height, width } = viewport;
  // A first measure, or a rotation: nothing to compare with yet.
  if (width !== state.width) {
    return { open: textEntryFocused, tallest: height, width, raised: false, dismissed: false };
  }
  const tallest = Math.max(state.tallest, height);
  if (!textEntryFocused) {
    return { open: false, tallest, width, raised: false, dismissed: false };
  }
  if (height < tallest * KEYBOARD_SHARE) {
    return { open: true, tallest, width, raised: true, dismissed: false };
  }
  if (state.raised) {
    return { open: false, tallest, width, raised: false, dismissed: true };
  }
  return { open: !state.dismissed, tallest, width, raised: false, dismissed: state.dismissed };
}
