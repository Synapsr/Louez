import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

// Inside the Louez app, the Stripe refresh page hands the new onboarding link
// to a browser session. The app starts one only on a tap: never on load.

type Outcome = "completed" | "cancelled" | "failed" | "left";
let outcome: Outcome = "cancelled";
const startAuthSession = mock.fn(async (_url: string): Promise<Outcome> => outcome);
const replace = mock.fn((_path: string) => {});

const toasts: { title: string; actionProps?: { children: string; onClick(): void } }[] = [];

mock.module("@/lib/native/capabilities", { namedExports: { startAuthSession } });

mock.module("next/navigation", { namedExports: { useRouter: () => ({ replace }) } });
mock.module("next-intl", { namedExports: { useTranslations: () => (key: string) => key } });
mock.module("@/components/dashboard/dashboard-breadcrumbs-context", {
  namedExports: { DashboardBreadcrumbLabel: () => null },
});

let NativeAuthSessionRelaunch: typeof import("./native-auth-session-relaunch").NativeAuthSessionRelaunch;

before(async () => {
  ({ NativeAuthSessionRelaunch } = await import("./native-auth-session-relaunch"));
  const { toastManager } = await import("@louez/ui");
  mock.method(toastManager, "add", (toast: (typeof toasts)[number]) => {
    toasts.push(toast);
    return "toast";
  });
});

const STRIPE_URL = "https://connect.stripe.com/setup/e/acct_1/abc";
const PAYMENTS = "/dashboard/settings/payments";

let root: Root | null = null;
let container: HTMLElement | null = null;

const render = () => {
  container = document.createElement("div");
  document.body.append(container);
  act(() => {
    root = createRoot(container as HTMLElement);
    root.render(<NativeAuthSessionRelaunch url={STRIPE_URL} cancelPath={PAYMENTS} />);
  });
};

const resumeButton = (): HTMLButtonElement => {
  const button = [...(container?.querySelectorAll("button") ?? [])].find(
    (element) => element.textContent === "resume",
  );
  assert.ok(button, "the resume button");
  return button;
};

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  startAuthSession.mock.resetCalls();
  replace.mock.resetCalls();
  toasts.length = 0;
});

test("nothing opens until the button is tapped", () => {
  render();
  assert.equal(startAuthSession.mock.callCount(), 0);
  assert.ok(resumeButton());
});

test("a tap opens the new link in a browser session", async () => {
  outcome = "completed";
  render();
  await act(async () => {
    resumeButton().click();
  });
  assert.deepEqual(
    startAuthSession.mock.calls.map((call) => call.arguments[0]),
    [STRIPE_URL],
  );
  assert.equal(replace.mock.callCount(), 0);
});

test("given up, the payment settings show again", async () => {
  outcome = "cancelled";
  render();
  await act(async () => {
    resumeButton().click();
  });
  assert.deepEqual(
    replace.mock.calls.map((call) => call.arguments[0]),
    [PAYMENTS],
  );
});

test("a session the app could not run says so, with a retry, and stays on the page", async () => {
  outcome = "failed";
  render();
  await act(async () => {
    resumeButton().click();
  });
  assert.equal(replace.mock.callCount(), 0);
  assert.equal(resumeButton().disabled, false);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0]?.actionProps?.children, "tryAgain");
  outcome = "completed";
  await act(async () => {
    toasts[0]?.actionProps?.onClick();
  });
  assert.deepEqual(
    startAuthSession.mock.calls.map((call) => call.arguments[0]),
    [STRIPE_URL, STRIPE_URL],
  );
});
