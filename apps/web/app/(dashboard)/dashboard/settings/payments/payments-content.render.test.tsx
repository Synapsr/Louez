import "@/lib/testing/install-dom";
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";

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
setFetchHandler(async () => {
  throw new Error("no call expected");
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
  chosenForDeposits: null,
  currency: "EUR",
  canConnect: true,
  processors: [MOLLIE, RAZORPAY],
  ...patch,
});

const render = async (
  account: StoreStripeAccountView,
  stripeConfigured = true,
  processors: PaymentProcessorsView | null = null,
  stripe: { offered: boolean; accountId: string | null } = {
    offered: true,
    accountId: "acct_shared",
  },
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
              stripeAccountId={stripe.accountId}
              stripeChargesEnabled={stripe.accountId !== null}
              stripeOnboardingComplete
              reservationMode="payment"
              stripeConfigured={stripeConfigured}
              stripeOffered={stripe.offered}
              defaultCurrency="EUR"
              account={account}
              migrationOffer={null}
              legacyAccounts={[]}
              paymentInstructions={null}
              onlinePayments={stripe.accountId !== null}
              onlinePaymentsOffered={(processors?.processors.length ?? 1) > 0}
              processors={processors}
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

const ACCOUNT = { shared: false, finances: FINANCES, dashboardOpenable: true };
const MOLLIE_PAGE = "/dashboard/settings/payments/processors/mollie";
const SERVES = { chargesCurrency: true, opensInCountry: true };
const PAYPAL = { ...MOLLIE, key: "paypal" as const, name: "PayPal" };
const link = (href: string) => document.querySelector(`a[href="${href}"]`);
const button = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("button, a")].find((element) =>
    element.textContent?.includes(label),
  );
const name = (message: string) => message.replaceAll("{name}", "Mollie");

test("how customers pay with no processor is one tile, with Stripe and without it", async () => {
  for (const stripeConfigured of [true, false]) {
    await render(ACCOUNT, stripeConfigured);
    assert.ok(link("/dashboard/settings/payments/instructions"), `${stripeConfigured}`);
    // A member who may not choose a processor is offered no list of them.
    assert.equal(link("/dashboard/settings/payments/processors"), null);
    unmount?.();
    unmount = null;
  }
});

test("three processors at most stand beside Stripe, the list holds the others", async () => {
  const more = (["sumup", "square"] as const).map((key) => ({ ...MOLLIE, key, name: key }));
  await render(ACCOUNT, true, processorsOf({ processors: [MOLLIE, PAYPAL, ...more, RAZORPAY] }));
  assert.ok(text().includes(words.processors.title));
  for (const key of ["mollie", "paypal", "sumup"]) {
    assert.ok(link(`/dashboard/settings/payments/processors/${key}`), key);
  }
  assert.equal(link("/dashboard/settings/payments/processors/square"), null);
  assert.ok(!text().includes("Razorpay"));
  assert.ok(link("/dashboard/settings/payments/processors"));
  // The keys are typed on the processor's own page: the only field here is the list's hidden one.
  assert.equal(document.querySelectorAll('input:not([aria-hidden="true"])').length, 0);
});

test("Stripe is not offered where it opens no account, unless the store has one already", async () => {
  const view = processorsOf({ currency: "INR", processors: [{ ...RAZORPAY, ...SERVES }] });
  await render(ACCOUNT, true, view, { offered: false, accountId: null });
  assert.ok(link("/dashboard/settings/payments/processors/razorpay"));
  assert.ok(text().includes(words.processors.titleAlone));
  assert.ok(!text().includes("Stripe"), text());
  unmount?.();
  await render(ACCOUNT, true, view, { offered: false, accountId: "acct_shared" });
  assert.ok(text().includes("Stripe"));
  // Nothing serves the store: it reads how requests go, and is asked to connect nothing.
  unmount?.();
  await render(ACCOUNT, true, processorsOf({ processors: [] }), {
    offered: false,
    accountId: null,
  });
  assert.ok(text().includes(words.flowExplanation.steps.requestSubmitted));
  assert.ok(!text().includes(words.flowExplanation.suggestions.enableStripe.description));
  assert.ok(!text().includes("Stripe"), text());
});

test("one in use comes first and says a test key takes no money; Stripe says what it holds", async () => {
  const connection = {
    mode: "test" as const,
    accountName: "Ar Mor",
    keyHint: "test_…lXsM",
    refused: false,
    pageRefused: false,
  };
  await render(
    ACCOUNT,
    true,
    processorsOf({ chosen: "mollie", processors: [{ ...MOLLIE, connection }, PAYPAL] }),
  );
  assert.ok(text().includes(name(words.processors.inUseDescription)));
  assert.ok(text().includes(words.processors.testModeWarning));
  assert.ok(text().includes(name(words.processors.stripeNotUsed)));
  assert.ok(button(words.processors.useStripe));
  assert.equal(button(words.processors.manage)?.getAttribute("href"), MOLLIE_PAGE);
  // Managed there, it is no longer one of the others.
  assert.equal(document.querySelectorAll(`a[href="${MOLLIE_PAGE}"]`).length, 1);
});

test("the deposits go with the payments, or elsewhere, where a test key guarantees none", async () => {
  await render(ACCOUNT, true, processorsOf());
  assert.ok(text().includes(words.processors.deposits.asPayments.replace("{name}", "Stripe")));
  assert.ok(link("/dashboard/settings/payments/processors?for=deposits"));
  assert.ok(!text().includes(words.processors.deposits.testModeWarning));
  unmount?.();

  const connection = {
    mode: "test" as const,
    accountName: "Ar Mor",
    keyHint: "…f0gH",
    refused: false,
    pageRefused: false,
  };
  const swikly = { ...MOLLIE, key: "swikly" as const, name: "Swikly", connection };
  await render(
    ACCOUNT,
    true,
    processorsOf({ chosenForDeposits: "swikly", processors: [MOLLIE, swikly] }),
  );
  assert.ok(text().includes(words.processors.deposits.testModeWarning));
  assert.ok(link("/dashboard/settings/payments/processors/swikly?for=deposits"));

  unmount?.();
  const refusing = { ...swikly, connection: { ...connection, pageRefused: true } };
  await render(
    ACCOUNT,
    true,
    processorsOf({ chosenForDeposits: "swikly", processors: [MOLLIE, refusing] }),
  );
  assert.ok(text().includes(words.processors.pageRefused.replaceAll("{name}", "Swikly")));
});

test("an instance with no Stripe of its own offers Stripe by key among the others", async () => {
  const stripe = { ...MOLLIE, key: "stripe" as const, name: "Stripe" };
  await render(ACCOUNT, false, processorsOf({ processors: [stripe, MOLLIE] }));
  assert.ok(text().includes(words.processors.titleAlone));
  assert.ok(link("/dashboard/settings/payments/processors/stripe"));
});
