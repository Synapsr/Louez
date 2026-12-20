"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type UseCopyToClipboardOptions = {
  /** How long `copied` stays true after a copy, in milliseconds. */
  timeout?: number;
  /**
   * Falls back to a hidden textarea and `document.execCommand("copy")` when
   * the Clipboard API is missing or refuses (an insecure context, an old
   * webview). Off by default: the legacy path is deprecated.
   */
  legacyFallback?: boolean;
  onCopy?: (text: string) => void;
  onError?: (error: unknown) => void;
};

type UseCopyToClipboardResult = {
  /** Copies `text`; resolves to whether it reached the clipboard. */
  copy: (text: string) => Promise<boolean>;
  /** True for `timeout` ms after a successful copy. */
  copied: boolean;
  /** Clears `copied` (and its timer) right away. */
  reset: () => void;
};

function copyWithTextarea(text: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "0";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";

  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.body.appendChild(textarea);
  textarea.select();

  try {
    return document.execCommand("copy");
  } finally {
    textarea.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

function useCopyToClipboard({
  timeout = 2000,
  legacyFallback = false,
  onCopy,
  onError,
}: UseCopyToClipboardOptions = {}): UseCopyToClipboardResult {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Latest callbacks, so `copy` stays stable across renders.
  const onCopyRef = useRef(onCopy);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onCopyRef.current = onCopy;
    onErrorRef.current = onError;
  });

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // A copy that settles after unmount must not set state or start a timer.
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimer();
    };
  }, [clearTimer]);

  const reset = useCallback(() => {
    clearTimer();
    setCopied(false);
  }, [clearTimer]);

  const copy = useCallback(
    async (text: string) => {
      clearTimer();

      try {
        try {
          if (!navigator.clipboard?.writeText) {
            throw new Error("Clipboard API unavailable");
          }
          await navigator.clipboard.writeText(text);
        } catch (error) {
          if (!legacyFallback || !copyWithTextarea(text)) throw error;
        }
      } catch (error) {
        if (mountedRef.current) setCopied(false);
        onErrorRef.current?.(error);
        return false;
      }

      if (!mountedRef.current) {
        onCopyRef.current?.(text);
        return true;
      }

      // Another copy may have settled while this one was pending.
      clearTimer();
      setCopied(true);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setCopied(false);
      }, timeout);
      onCopyRef.current?.(text);
      return true;
    },
    [clearTimer, legacyFallback, timeout],
  );

  return { copy, copied, reset };
}

export { useCopyToClipboard, type UseCopyToClipboardOptions, type UseCopyToClipboardResult };
