"use client";

import { useState, type FocusEvent } from "react";

/** Fields that raise a phone's keyboard: not ticks, buttons or pickers. */
const TEXT_ENTRY = [
  "textarea",
  "[contenteditable='']",
  "[contenteditable='true']",
  "input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=reset], [type=range], [type=color], [type=file], [type=hidden])",
].join(", ");

export const isTextEntry = (target: EventTarget | null): boolean =>
  target instanceof Element && target.matches(TEXT_ENTRY);

/**
 * Whether a text field inside the element is being typed in: on a phone, its
 * keyboard is up. Spread `focusHandlers` on the element (focus events bubble
 * in React).
 */
export const useTextEntryFocus = () => {
  const [typing, setTyping] = useState(false);

  return {
    typing,
    focusHandlers: {
      onFocus: (event: FocusEvent) => setTyping(isTextEntry(event.target)),
      // Focus moving to another field keeps it; leaving the fields ends it.
      onBlur: (event: FocusEvent) => setTyping(isTextEntry(event.relatedTarget)),
    },
  };
};
