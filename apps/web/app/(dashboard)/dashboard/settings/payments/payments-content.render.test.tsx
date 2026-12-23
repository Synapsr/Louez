import "@/lib/testing/install-dom";
import { rpcAnswer, setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";

import { mount, pointerClick, settle, typeInto } from "@/lib/testing/dom";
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
const sent: Array<{ url: string; body: string }> = [];
let answers = false;
setFetchHandler(async (request) => {
  if (!answers) throw new Error("no call expected");
  sent.push({ url: request.url, body: await request.text() });
  return rpcAnswer({ status: "ready", mode: "live" });
});

// Loaded once its modules are replaced.
const loadContent = () => import("./payments-content");

const words = messages.dashboard.settings.payments;
// Nothing kept after a call: a timer would hold the test process open.
const queryClient = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } });

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const MOLLIE: PaymentProcessorsView["processors"][number] = {
  key: "mollie",
  name: "Mollie",
  chargesCurrency: true,
  opensInCountry: true,
  connection: null,
};
const RAZORPAY: PaymentProcessorsView["processors"][number] = {
  ...MOLLIE,
  key: "razorpay",
  name: "Razorpay",
  chargesCurrency: false,
  opensInCountry: false,
};
const processorsOf = (patch: Partial<PaymentProcessorsView> = {}): PaymentProcessorsView => ({
  chosen: "stripe_connect",
  currency: "EUR",
  canConnect: true,
  processors: [MOLLIE, RAZORPAY],
  ...patch,
});

const render = async (
  account: StoreStripeAccountView,
  stripeConfigured = true,
  processors: PaymentProcessorsView | null = null,
) => {
  const { PaymentsContent } = await loadContent();
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <QueryClientProvider client={queryClient}>
          <KeyboardShortcutsProvider initialShortcuts={{}}>
            <PaymentsContent
              stripeAccountId="acct_shared"
              stripeChargesEnabled
              stripeOnboardingComplete
              reservationMode="payment"
              stripeConfigured={stripeConfigured}
              stripeInCountry
              defaultCurrency="EUR"
              account={account}
              migrationOffer={null}
              legacyAccounts={[]}
              paymentInstructions={null}
              onlinePayments
              processors={processors}
              storeUrl="https://shop.louez.test"
              billed
              canRequest={false}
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

const ACCOUNT = { shared: false, finances: FINANCES, dashboardOpenable: true };
const button = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("button, a")].find((element) =>
    (element.getAttribute("aria-label") ?? element.textContent ?? "").includes(label),
  );
const press = (label: string) => {
  const element = button(label);
  assert.ok(element, label);
  pointerClick(element);
};
const submitKey = () => {
  const element = document.querySelector<HTMLElement>('[role="dialog"] [type="submit"]');
  assert.ok(element);
  pointerClick(element);
};
const name = (message: string) => message.replaceAll("{name}", "Mollie");

test("the processors that serve the store's currency and country are offered beside Stripe", async () => {
  await render(ACCOUNT, true, processorsOf());
  assert.ok(text().includes(words.processors.title));
  assert.ok(text().includes(words.processors.about.mollie));
  assert.ok(!text().includes("Razorpay"));
});

test("connecting one: its key page, the shop to declare there, what changes, then the key", async () => {
  await render(ACCOUNT, true, processorsOf());
  press(name(words.processors.connectName));
  await settle();
  const link = button(name(words.processors.dialog.openKeyPage));
  assert.equal(
    link?.getAttribute("href"),
    "https://my.mollie.com/dashboard/developers/api-access-tokens",
  );
  assert.equal(link?.getAttribute("rel"), "noopener noreferrer");
  assert.ok(text().includes("https://shop.louez.test"));
  assert.ok(text().includes(words.processors.dialog.changes.commission));
  const input = document.querySelector<HTMLInputElement>('[name="apiKey"]');
  assert.ok(input);
  assert.ok(input.hasAttribute("data-openreplay-obscured"));

  typeInto(input, "not a key");
  submitKey();
  await settle();
  assert.ok(text().includes(name(words.processors.dialog.fieldInvalid)), text());

  answers = true;
  typeInto(input, "live_dHar4XY7LxsDOtmnkVtjNVWXLSlXsM");
  submitKey();
  await settle();
  answers = false;
  assert.equal(sent.length, 1);
  assert.ok(sent[0]?.url.endsWith("/dashboard/paymentProcessors/connect"));
  assert.ok(sent[0]?.body.includes("live_dHar4XY7LxsDOtmnkVtjNVWXLSlXsM"));
});

test("one in use: Stripe says what it still holds, and a test key says no money comes", async () => {
  const connection = {
    mode: "test" as const,
    accountName: "Ar Mor",
    keyHint: "test_…lXsM",
    refused: false,
  };
  await render(
    ACCOUNT,
    true,
    processorsOf({ chosen: "mollie", processors: [{ ...MOLLIE, connection }] }),
  );
  assert.ok(text().includes(name(words.processors.stripeNotUsed)));
  assert.ok(button(words.processors.useStripe));
  assert.ok(text().includes("test_…lXsM"));
  assert.ok(text().includes(words.processors.testModeWarning));
});

test("an instance with no Stripe of its own offers Stripe by key, and says when it can keep none", async () => {
  const stripe = { ...MOLLIE, key: "stripe" as const, name: "Stripe" };
  await render(ACCOUNT, false, processorsOf({ canConnect: false, processors: [stripe, MOLLIE] }));
  assert.ok(text().includes(words.processors.titleAlone));
  assert.ok(text().includes(words.processors.about.stripe));
  assert.ok(text().includes(words.processors.notConfigured));
  assert.ok(button("Connect Stripe")?.hasAttribute("disabled"));
});
