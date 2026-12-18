"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { Spinner } from "@louez/ui/components/spinner";

import type { DemoVerticalKey } from "@/lib/demo/verticals/types";

type StartError = "rate_limited" | "capacity" | "failed";
type StartAnswer = {
  ok: boolean;
  body: { redirectTo?: string; error?: string; retryAfterSeconds?: number | null };
};

type LaunchState =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "ready" }
  | { kind: "error"; error: StartError };

declare global {
  interface Window {
    /** The request the page's HTML sent before hydration (app/demo/[vertical]/page.tsx). */
    __louezDemoStart?: Promise<StartAnswer>;
    /** Set by that request when it already sent the browser to the storefront. */
    __louezDemoNavigating?: boolean;
  }
}

/** A busy instance asks to come back in a few seconds: the launcher waits and asks again, a few times. */
const MAX_BUSY_RETRIES = 3;

const requestStart = (vertical: DemoVerticalKey): Promise<StartAnswer> =>
  fetch("/api/demo/start", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ vertical }),
  })
    .then(async (response) => ({ ok: response.ok, body: await response.json().catch(() => ({})) }))
    .catch(() => ({ ok: false, body: {} }));

/**
 * Opens the visitor's demo store (POST /api/demo/start) and goes to its
 * storefront. The page's HTML already sent the request; this takes its answer
 * over. A visitor signed in to their own account confirms first, as the demo
 * signs them out of it.
 */
export const DemoLauncher = ({
  vertical,
  autoStart,
  signedIn,
}: {
  vertical: DemoVerticalKey;
  autoStart: boolean;
  signedIn: boolean;
}) => {
  const t = useTranslations("demo.launcher");
  const [state, setState] = useState<LaunchState>({ kind: autoStart ? "starting" : "idle" });
  const started = useRef(false);

  const start = useCallback(
    async (early?: Promise<StartAnswer>) => {
      setState({ kind: "starting" });
      let answer = await (early ?? requestStart(vertical));
      for (
        let retry = 0;
        !answer.ok && answer.body.error === "capacity" && retry < MAX_BUSY_RETRIES;
        retry++
      ) {
        const seconds = Math.min(answer.body.retryAfterSeconds ?? 3, 10);
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
        answer = await requestStart(vertical);
      }
      if (answer.ok && answer.body.redirectTo) {
        setState({ kind: "ready" });
        // The early request may already be navigating to the storefront.
        if (window.__louezDemoNavigating) return;
        const target = answer.body.redirectTo;
        window.setTimeout(() => window.location.assign(target), 120);
        return;
      }
      const error = answer.body.error;
      setState({
        kind: "error",
        error: error === "capacity" || error === "rate_limited" ? error : "failed",
      });
    },
    [vertical],
  );

  useEffect(() => {
    if (!autoStart || started.current) return;
    started.current = true;
    const early = window.__louezDemoStart;
    window.__louezDemoStart = undefined;
    void start(early);
  }, [autoStart, start]);

  if (state.kind === "starting" || state.kind === "ready") {
    return (
      <div
        role="status"
        className="mt-xxl flex items-center gap-m text-body-m text-muted-foreground"
      >
        <Spinner aria-hidden className="size-4 motion-reduce:animate-none" />
        {state.kind === "ready" ? t("ready") : t("preparing")}
      </div>
    );
  }

  return (
    <div className="mt-xxl flex w-full flex-col items-center gap-xl">
      {signedIn ? <p className="text-body-m text-balance">{t("signedInNotice")}</p> : null}
      {state.kind === "error" ? (
        <FieldError role="alert">{t(`errors.${state.error}`)}</FieldError>
      ) : null}
      <Button size="lg" onClick={() => void start()}>
        {state.kind === "error" ? t("retry") : t("start")}
      </Button>
    </div>
  );
};
