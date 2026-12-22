import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, type ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { platformErrors } from "@louez/api/platform/errors";
import { toastManager } from "@louez/ui";

import { mount, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

// The payment settings' card of an account the store left: its balance and its Stripe
// space for a member who may see the whole account; neither for an account other stores
// they do not manage share; no Stripe space for an account Stripe gives none. The tab is
// opened from the click, then sent to the address the server gives. The server's answer
// is replaced.

let answer: { url: string } | Error;
const asked: unknown[] = [];
mock.module("@/lib/queries/stripe-account.queries", {
  namedExports: {
    stripeAccountMutations: {
      openLegacyDashboard: () => ({
        mutationFn: async (input: unknown) => {
          asked.push(input);
          if (answer instanceof Error) throw answer;
          return answer;
        },
      }),
    },
  },
});

// Loaded once its query module is replaced.
const loadCard = () => import("./stripe-legacy-account-card");

const words = messages.dashboard.stripeAccountMigration.legacy;
const paymentWords = messages.dashboard.settings.payments;

/** The tabs the card opened, and where each was sent. */
let opened: Array<{ url: string; closed: boolean; opener: unknown }> = [];
/** Where this tab was sent, when the browser opened none. */
let assigned: string[] = [];
let popupBlocked = false;

/** Its mutations are never collected: a pending timer would keep the test running. */
const queryClient = new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } });

let unmount: (() => void) | null = null;
beforeEach(() => {
  answer = { url: "https://connect.stripe.test/express/acct_left" };
  asked.length = 0;
  opened = [];
  assigned = [];
  popupBlocked = false;
  mock.method(window, "open", () => {
    if (popupBlocked) return null;
    const tab = { url: "about:blank", closed: false, opener: window as unknown };
    opened.push(tab);
    return {
      set opener(value: unknown) {
        tab.opener = value;
      },
      location: {
        set href(url: string) {
          tab.url = url;
        },
      },
      close: () => {
        tab.closed = true;
      },
    };
  });
  mock.method(window.location, "assign", (url: string) => {
    assigned.push(url);
  });
});
afterEach(() => {
  unmount?.();
  unmount = null;
  mock.restoreAll();
});

type Account = ComponentProps<
  Awaited<ReturnType<typeof loadCard>>["StripeLegacyAccountCard"]
>["account"];
const ACCOUNT: Account = {
  accountId: "acct_left",
  shared: false,
  balances: [{ currency: "EUR", availableAmount: 12_500, pendingAmount: 0 }],
  dashboardKind: "express",
};

const render = async (account: Partial<Account> = {}) => {
  const { StripeLegacyAccountCard } = await loadCard();
  const mounted = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <StripeLegacyAccountCard account={{ ...ACCOUNT, ...account }} defaultCurrency="EUR" />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  unmount = mounted.unmount;
  await settle();
  return mounted.container;
};

const text = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";
const openButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
    [words.open, paymentWords.openDashboard].some((label) => button.textContent?.includes(label)),
  );

test("an account the member may see whole: its balance and its Stripe space", async () => {
  await render();
  assert.ok(text().includes(words.title));
  assert.ok(text().includes("125.00"), text());
  assert.ok(openButton()?.textContent?.includes(words.open));
  assert.ok(!text().includes(paymentWords.sharedAccount));
});

test("an account other stores the member does not manage share: neither its balance nor its space", async () => {
  await render({ shared: true, balances: null, dashboardKind: null });
  assert.ok(text().includes(paymentWords.sharedAccount));
  assert.ok(!text().includes(paymentWords.finances.available));
  assert.ok(!text().includes(paymentWords.finances.unavailable));
  assert.equal(openButton(), undefined);
});

test("an account Stripe gives no dashboard has no Stripe space to open", async () => {
  await render({ dashboardKind: "none" });
  assert.ok(text().includes("125.00"));
  assert.equal(openButton(), undefined);
});

test("the tab opens from the click, without access to the page, then goes to the account's space", async () => {
  await render();
  const button = openButton();
  assert.ok(button);
  act(() => button.click());
  // Opened at once, before the server answered.
  assert.equal(opened.length, 1);
  assert.equal(opened[0]?.opener, null);
  await settle();
  assert.deepEqual(asked, [{ accountId: "acct_left" }]);
  assert.equal(opened[0]?.url, "https://connect.stripe.test/express/acct_left");
  assert.deepEqual(assigned, []);
});

test("a browser that opened no tab: this tab goes to the space instead", async () => {
  popupBlocked = true;
  await render({ dashboardKind: "full" });
  const button = openButton();
  assert.ok(button);
  assert.ok(button.textContent?.includes(paymentWords.openDashboard));
  answer = { url: "https://dashboard.stripe.com/acct_left/payments" };
  act(() => button.click());
  await settle();
  assert.deepEqual(assigned, ["https://dashboard.stripe.com/acct_left/payments"]);
});

test("a refusal closes the tab it opened and says why", async () => {
  const toasts: unknown[] = [];
  mock.method(toastManager, "add", (toast: unknown) => {
    toasts.push(toast);
    return "toast";
  });
  answer = platformErrors.permissionDenied("manage_settings");
  await render();
  const button = openButton();
  assert.ok(button);
  act(() => button.click());
  await settle();
  assert.equal(opened[0]?.closed, true);
  assert.equal(opened[0]?.url, "about:blank");
  assert.deepEqual(toasts, [{ title: messages.errors.permissionDenied, type: "error" }]);
});
