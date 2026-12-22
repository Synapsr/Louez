import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { stripeAccountErrors } from "@louez/api/contracts/stripe-account";
import { platformErrors } from "@louez/api/platform/errors";
import { toastManager } from "@louez/ui";

import { StoreProvider } from "@/contexts/store-context";
import { mount, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";
import frMessages from "@/messages/fr.json";

// The payment settings' offer of the store's own Stripe account: its words, the button
// that sends the member to Stripe's onboarding (counted from `settings`), and, once the
// onboarding is under way, its state, its resumption and the way to give it up. The
// server's answers and analytics are replaced.

let refreshes = 0;
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({
      refresh: () => {
        refreshes += 1;
      },
    }),
  },
});

const actions: Array<[string, ...unknown[]]> = [];
let startRefusal: Error | null = null;
let outcome: "canceled" | "switched" | "gone" = "canceled";
mock.module("@/lib/queries/stripe-account.queries", {
  namedExports: {
    stripeAccountMutations: {
      openMigration: () => ({
        mutationFn: async (input: unknown) => {
          actions.push(["start", input]);
          if (startRefusal) throw startRefusal;
          return { url: "https://connect.stripe.test/onboarding/acct_new" };
        },
      }),
      cancelMigration: () => ({
        mutationFn: async (input: unknown) => {
          actions.push(["cancel", input]);
          return { outcome };
        },
      }),
    },
  },
});

const views: Array<Record<string, unknown>> = [];
mock.module("@/lib/product-analytics/stripe-account-migration-client", {
  namedExports: {
    captureStripeAccountMigrationPromptViewed: (properties: Record<string, unknown>) => {
      views.push(properties);
    },
  },
});

// Loaded once its modules are replaced.
const loadCard = () => import("./stripe-account-migration-card");

const words = messages.dashboard.stripeAccountMigration;

/** Its mutations are never collected: a pending timer would keep the test running. */
const queryClient = new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } });

let unmount: (() => void) | null = null;
let assigned: string[] = [];
beforeEach(() => {
  actions.length = 0;
  views.length = 0;
  refreshes = 0;
  startRefusal = null;
  outcome = "canceled";
  assigned = [];
  // Leaving for Stripe is recorded, never followed.
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      set href(url: string) {
        assigned.push(url);
      },
    },
  });
});
afterEach(() => {
  unmount?.();
  unmount = null;
  mock.restoreAll();
});

const render = async (onboarding: boolean) => {
  const onboardingAccountId = onboarding ? "acct_onboarding" : null;
  const { StripeAccountMigrationCard } = await loadCard();
  const mounted = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <StoreProvider storeId="store_card" currency="EUR" storeSlug="card" storeName="Card">
        <QueryClientProvider client={queryClient}>
          <StripeAccountMigrationCard onboardingAccountId={onboardingAccountId} />
        </QueryClientProvider>
      </StoreProvider>
    </NextIntlClientProvider>,
  );
  unmount = mounted.unmount;
  await settle();
  return mounted.container;
};

const text = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";
const buttonNamed = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === name,
  );

test("the offer: what changes, and the button to the store's own account; counted from settings", async () => {
  await render(false);
  assert.ok(text().includes(words.title));
  // What changes, as three short lines (the home banner keeps the sentence).
  for (const benefit of Object.values(words.benefits)) assert.ok(text().includes(benefit));
  assert.ok(text().includes(words.verifyNote));
  assert.ok(buttonNamed(words.start));
  assert.equal(buttonNamed(words.cancel), undefined);
  assert.ok(!text().includes(words.onboardingStatus));
  assert.deepEqual(views, [{ storeId: "store_card", surface: "settings" }]);
});

test("the button starts the move from settings and sends the browser to Stripe", async () => {
  await render(false);
  const start = buttonNamed(words.start);
  assert.ok(start);
  act(() => start.click());
  await settle();
  assert.deepEqual(actions, [["start", { storeId: "store_card", surface: "settings" }]]);
  assert.deepEqual(assigned, ["https://connect.stripe.test/onboarding/acct_new"]);
});

test("a refused start says why and stays", async () => {
  const toasts: unknown[] = [];
  mock.method(toastManager, "add", (toast: unknown) => {
    toasts.push(toast);
    return "toast";
  });
  startRefusal = platformErrors.permissionDenied("manage_settings");
  await render(false);
  const start = buttonNamed(words.start);
  assert.ok(start);
  act(() => start.click());
  await settle();
  assert.deepEqual(assigned, []);
  assert.deepEqual(toasts, [{ title: messages.errors.permissionDenied, type: "error" }]);
});

test("another store opened in another tab since: the start is refused, and said, nothing followed", async () => {
  const toasts: unknown[] = [];
  mock.method(toastManager, "add", (toast: unknown) => {
    toasts.push(toast);
    return "toast";
  });
  startRefusal = stripeAccountErrors.activeStoreChanged();
  await render(false);
  const start = buttonNamed(words.start);
  assert.ok(start);
  act(() => start.click());
  await settle();
  // The store the page shows is the one named to the server.
  assert.deepEqual(actions, [["start", { storeId: "store_card", surface: "settings" }]]);
  assert.deepEqual(assigned, []);
  assert.deepEqual(toasts, [{ title: messages.errors.activeStoreChanged, type: "error" }]);
});

test("an onboarding under way: its state, its resumption and the way to give it up", async () => {
  await render(true);
  assert.ok(text().includes(words.onboardingStatus));
  const resume = buttonNamed(words.resume);
  assert.ok(resume);
  assert.equal(buttonNamed(words.start), undefined);
  act(() => resume.click());
  await settle();
  assert.deepEqual(actions, [["start", { storeId: "store_card", surface: "settings" }]]);
});

test("giving up names the onboarding shown, confirms it, and reads the page again", async () => {
  const toasts: unknown[] = [];
  mock.method(toastManager, "add", (toast: unknown) => {
    toasts.push(toast);
    return "toast";
  });
  await render(true);
  const cancel = buttonNamed(words.cancel);
  assert.ok(cancel);
  act(() => cancel.click());
  await settle();
  assert.deepEqual(actions, [["cancel", { accountId: "acct_onboarding" }]]);
  assert.deepEqual(toasts, [{ title: words.canceled, type: "success" }]);
  assert.equal(refreshes, 1);
});

test("the webhook switched just before the click: the switch is said, never a cancellation", async () => {
  const toasts: unknown[] = [];
  mock.method(toastManager, "add", (toast: unknown) => {
    toasts.push(toast);
    return "toast";
  });
  outcome = "switched";
  await render(true);
  const cancel = buttonNamed(words.cancel);
  assert.ok(cancel);
  act(() => cancel.click());
  await settle();
  assert.deepEqual(toasts, [{ title: words.switched.title, type: "success" }]);
  assert.equal(refreshes, 1, "the page shows the switch");
});

test("an onboarding no longer under way: nothing is said to be canceled", async () => {
  const toasts: unknown[] = [];
  mock.method(toastManager, "add", (toast: unknown) => {
    toasts.push(toast);
    return "toast";
  });
  outcome = "gone";
  await render(true);
  const cancel = buttonNamed(words.cancel);
  assert.ok(cancel);
  act(() => cancel.click());
  await settle();
  assert.deepEqual(toasts, [{ title: words.cancelGone, type: "info" }]);
  assert.equal(refreshes, 1);
});

test("the French offer keeps its exact words", () => {
  const fr = frMessages.dashboard.stripeAccountMigration;
  assert.equal(fr.title, "Passez sur votre propre compte Stripe");
  assert.equal(
    fr.description,
    "Vous aurez votre propre tableau de bord Stripe complet, et les remboursements de vos nouveaux paiements ne seront plus bloqués quand ils dépassent votre solde disponible. Vos paiements continuent pendant l'inscription : rien ne change pour vos clients. Stripe vous demandera de vérifier votre identité et votre compte bancaire.",
  );
  assert.equal(fr.start, "Passer sur mon propre compte Stripe");
  assert.equal(fr.onboardingStatus, "Inscription en cours");
  assert.equal(fr.resume, "Reprendre l'inscription Stripe");
  assert.equal(fr.cancel, "Annuler le changement");
  assert.equal(fr.legacy.title, "Ancien compte Stripe (remboursements uniquement)");
  assert.equal(fr.legacy.open, "Ouvrir mon ancien espace Stripe");
  assert.equal(fr.legacy.badge, "Ancien compte Stripe");
  assert.equal(
    fr.switched.title,
    "Vos nouveaux paiements arrivent maintenant sur votre propre compte Stripe.",
  );
});
