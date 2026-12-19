/**
 * The footer rule every modal shares (dialog, alert dialog, sheet, drawer).
 *
 * From `sm` up, the button that leaves without acting (Close, Cancel, Later)
 * sits at the start of the footer and the action(s) at the end. A button is
 * that way out when it carries `data-dismiss`: the Close parts
 * (`DialogClose`, `AlertDialogClose`, `SheetClose`, `DrawerClose`) set it
 * themselves, and a plain `<Button onClick={close}>` that cancels sets it by
 * hand (`<Button data-dismiss variant="ghost">`).
 *
 * A Close part dressed as the main action (`default` or `destructive`
 * variant) closes too, but it is the action, so it stays at the end; so does
 * a footer's only button. On a phone the footer stacks its buttons, main
 * action on top, and this rule leaves that order alone.
 */
export const MODAL_FOOTER_DISMISS_START =
  "sm:[&>[data-dismiss]:not(:only-child,[data-variant=default],[data-variant=destructive])]:order-first sm:[&>[data-dismiss]:not(:only-child,[data-variant=default],[data-variant=destructive])]:me-auto";

/** Spread on a Close part so the footer can tell it is a way out. */
export const MODAL_DISMISS_ATTRIBUTE = { "data-dismiss": "" } as const;
