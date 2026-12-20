"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import { authClient } from "@louez/auth/client";

import {
  SUPERSEDED,
  cancelPasskeyRun,
  passkeyAutofillAvailable,
  runPasskeyCeremony,
} from "@/components/auth/util.passkey-ceremony";
import {
  authenticationAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";
import { getAuthErrorCode } from "@/lib/utils/util.auth-error";

import { useCallbackUrl } from "./use-callback-url";
import type { AuthMode } from "./util.auth-door";
import { type AutofillErrorKey, classifyPasskeyAutofillResult } from "./util.passkey-autofill";

/** Under the 300 s life of Better Auth's challenge: never offer an expired one. */
const REFRESH_AFTER_MS = 240_000;
const REFRESH_CHECK_MS = 30_000;
const RETRY_DELAY_MS = 1_000;
/** Per mount; refreshes do not count. */
const MAX_RETRIES = 3;

/**
 * Tells the browser's passkey manager that a credential no longer exists on the server, so it
 * stops offering it (Chrome 132+). Silently skipped elsewhere.
 */
const forgetDeletedPasskey = async (credentialId: string | undefined) => {
  const credentials: unknown = globalThis.PublicKeyCredential;
  if (
    !credentialId ||
    typeof credentials !== "function" ||
    !("signalUnknownCredential" in credentials) ||
    typeof credentials.signalUnknownCredential !== "function"
  ) {
    return;
  }
  try {
    await credentials.signalUnknownCredential.call(credentials, {
      rpId: window.location.hostname,
      credentialId,
    });
  } catch {
    // Only a hint to the browser: nothing to tell the person.
  }
};

/**
 * Offers the visitor's passkeys in the e-mail field's autofill (WebAuthn conditional mediation,
 * the field carries `autocomplete="… webauthn"`). One options request per view, one more every
 * four minutes while the page stays open, and at most three silent retries after a dismissed
 * sheet. `pause` hands the ceremony over to the explicit link; `resume` takes it back.
 *
 * A ceremony already waiting in the browser outlives this hook: SimpleWebAuthn keeps its abort
 * controller to itself, so only the next ceremony aborts it. Until then it can only surface in a
 * field whose `autocomplete` ends in `webauthn`, so callers set that token only while `enabled`.
 */
export const usePasskeyAutofill = ({ enabled, mode }: { enabled: boolean; mode: AuthMode }) => {
  const t = useTranslations("auth.passkey");
  const callbackUrl = useCallbackUrl();
  const posthog = usePostHog();
  const [errorKey, setErrorKey] = useState<AutofillErrorKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [paused, setPaused] = useState(false);
  const retries = useRef(0);

  // Read at the time of the result: a new analytics client or callback does not restart the run.
  const report = useEffectEvent((outcome: "success" | "error", errorCode?: string | null) => {
    posthog.capture(productAnalyticsEvents.authPasskeyAutofillResult, {
      ...authenticationAnalyticsBaseProperties,
      auth_mode: mode,
      outcome,
      ...(outcome === "error" ? { error_code: errorCode } : {}),
    });
  });
  const continueSignedIn = useEffectEvent(() => window.location.assign(callbackUrl));

  useEffect(() => {
    if (!enabled || paused) return;
    let disposed = false;
    let token: symbol | null = null;
    let startedAt = 0;
    let retryTimer: number | undefined;

    const retry = () => {
      retryTimer = window.setTimeout(() => {
        if (disposed || retries.current >= MAX_RETRIES) return;
        retries.current += 1;
        setAttempt((n) => n + 1);
      }, RETRY_DELAY_MS);
    };

    // Deferred: StrictMode's mount, cleanup, mount clears this timer, so one request per view.
    const timer = window.setTimeout(async () => {
      if (disposed || !(await passkeyAutofillAvailable()) || disposed) return;
      const run = runPasskeyCeremony(() =>
        authClient.signIn.passkey({ autoFill: true, returnWebAuthnResponse: true }),
      );
      token = run.token;
      startedAt = Date.now();
      const result = await run.result;
      if (result === SUPERSEDED) return;
      const code = getAuthErrorCode(result.error);
      const outcome = classifyPasskeyAutofillResult({
        succeeded: Boolean(result.data) && !result.error,
        code,
      });
      if (outcome.kind === "success") {
        report("success");
        // Even after this step unmounted: the session exists now.
        continueSignedIn();
        return;
      }
      if (disposed) return;
      if (outcome.kind === "retrySilent") {
        retry();
        return;
      }
      if (outcome.kind === "visible") {
        setErrorKey(outcome.errorKey);
        report("error", code);
        if (code === "PASSKEY_NOT_FOUND") {
          void forgetDeletedPasskey(
            "webauthn" in result ? result.webauthn?.response.id : undefined,
          );
        }
        retry();
      }
    }, 0);

    const refreshIfOld = () => {
      if (
        !disposed &&
        token &&
        document.visibilityState === "visible" &&
        Date.now() - startedAt > REFRESH_AFTER_MS
      ) {
        // The cleanup forgets this run; the next one aborts its ceremony in the browser.
        setAttempt((n) => n + 1);
      }
    };
    const interval = window.setInterval(refreshIfOld, REFRESH_CHECK_MS);
    document.addEventListener("visibilitychange", refreshIfOld);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.clearTimeout(retryTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfOld);
      // Forgets a run still waiting for its turn; one already in the browser stays (see above).
      if (token) cancelPasskeyRun(token);
    };
  }, [enabled, paused, attempt]);

  return {
    error: errorKey ? t(errorKey) : null,
    pause: () => {
      setErrorKey(null);
      setPaused(true);
    },
    resume: () => setPaused(false),
  };
};
