/**
 * Whether a keyboard frame height means the software keyboard is actually up.
 * On iOS, rotating a device can fire keyboardWillShow / keyboardDidShow with
 * height 0 and no matching hide event; treating that as visible hides the tab
 * bar until a field is focused and dismissed.
 */
export function isKeyboardHeightVisible(height: number | null | undefined): boolean {
  return typeof height === "number" && Number.isFinite(height) && height > 0;
}
