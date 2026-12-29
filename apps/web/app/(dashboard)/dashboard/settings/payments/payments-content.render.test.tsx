import "@/lib/testing/install-dom";
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, settle } from "@/lib/testing/dom";
import type { StoreStripeAccountView } from "@/lib/stripe/store-account-view";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// The payment settings of a store whose Stripe account takes payments: its balance
// (on the card), payouts and dashboard for a member who may see the account whole; for an account
// other stores the member does not manage share, a note instead, and no dashboard
// button; none either for an account Stripe gives no dashboard. Nothing is fetched.

mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({ refresh: () => {} }),
    // The floating save bar reads the page it sits on.
    usePathname: () => "/dashboard/settings/payments",
  },
});
// The booking mode's "Edit" link: a plain anchor, without Next's prefetching.
mock.module("next/link", {
  defaultExport: ({ href, children, ...props }: { href: string; children?: unknown }) => (
    <a {...props} href={href}>
      {children as never}
    </a>
  ),
});
mock.module("@/lib/product-analytics/stripe-account-migration-client", {
  namedExports: { captureStripeAccountMigrationPromptViewed: () => {} },
});
setFetchHandler(() => Promise.reject(new Error("no call expected")));

// Loaded once its modules are replaced.
const loadContent = () => import("./payments-content");

const words = messages.dashboard.settings.payments;

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const render = async (account: StoreStripeAccountView, stripeConfigured = true) => {
  const { PaymentsContent } = await loadContent();
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <QueryClientProvider client={new QueryClient()}>
          <KeyboardShortcutsProvider initialShortcuts={{}}>
            <PaymentsContent
              stripeAccountId="acct_shared"
              stripeChargesEnabled
              stripeOnboardingComplete
              reservationMode="payment"
              stripeConfigured={stripeConfigured}
              defaultCurrency="EUR"
              account={account}
              migrationOffer={null}
              legacyAccounts={[]}
              paymentInstructions={null}
            />
          </KeyboardShortcutsProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();
};

const text = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";
const dashboardButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
    button.textContent?.includes(words.openDashboard),
  );

const FINANCES = {
  balances: [{ currency: "EUR", availableAmount: 90_000, pendingAmount: 12_500 }],
  payouts: [],
  payoutsNextCursor: null,
};

test("an account the member may see whole: its balance and its dashboard", async () => {
  await render({ shared: false, finances: FINANCES, dashboardOpenable: true });
  assert.ok(text().includes("900.00"), text());
  assert.ok(dashboardButton());
  assert.ok(!text().includes(words.sharedAccount));
});

test("an account another store shares, which the member does not manage: no figure, no dashboard", async () => {
  await render({ shared: true, finances: null, dashboardOpenable: false });
  assert.ok(text().includes(words.sharedAccount), text());
  assert.ok(!text().includes(words.finances.unavailable));
  assert.ok(!text().includes(words.finances.available));
  assert.equal(dashboardButton(), undefined);
});

test("an account Stripe gives no dashboard: its balance, no dashboard button", async () => {
  await render({ shared: false, finances: FINANCES, dashboardOpenable: false });
  assert.ok(text().includes("900.00"));
  assert.equal(dashboardButton(), undefined);
});

test("how customers pay another way is asked with Stripe, and on an instance without it", async () => {
  const account = { shared: false, finances: FINANCES, dashboardOpenable: true };
  for (const stripeConfigured of [true, false]) {
    await render(account, stripeConfigured);
    assert.ok(text().includes(words.instructions.title), `configured: ${stripeConfigured}`);
    assert.ok(document.querySelector('[name="link"]'));
    unmount?.();
    unmount = null;
  }
});
