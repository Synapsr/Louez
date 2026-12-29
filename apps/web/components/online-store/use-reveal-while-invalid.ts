"use client";

import { useState } from "react";

/**
 * Whether a field kept behind a switch that is off shows anyway: from the
 * moment it holds an error, and on while the merchant corrects it, so it
 * does not vanish mid-keystroke once valid. A reset or a save (both start
 * the form over, with no submit attempt) hides it again, as does leaving
 * the section.
 */
export const useRevealWhileInvalid = (invalid: boolean, submissionAttempts: number): boolean => {
  const [revealed, setRevealed] = useState(false);

  if (invalid && !revealed) setRevealed(true);
  if (!invalid && revealed && submissionAttempts === 0) setRevealed(false);

  return invalid || revealed;
};
