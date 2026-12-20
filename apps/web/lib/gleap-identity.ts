/**
 * The support widget's identity, forgotten on sign-out only where the widget
 * started (GleapProvider, with an API key): elsewhere Gleap is neither loaded
 * nor called.
 */
let forget: (() => void) | null = null;

export function onGleapStarted(clear: () => void): void {
  forget = clear;
}

export function forgetGleapIdentity(): void {
  forget?.();
}
