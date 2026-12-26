import "@/lib/testing/install-dom";
// Before the page, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import {
  type PaymentService,
  paymentServices,
  type StoreProcessor,
} from "@/app/(dashboard)/dashboard/settings/payments/util.payment-processors";
import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, pointerClick, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// The payment step of a new store: Louez's recommended service is taken without asking, Stripe
// where it opens accounts and another one where it does not, and nothing online where none
// serves the country. One joined with a key is connected without leaving the sign-up.

const visited: string[] = [];
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({ push: (path: string) => visited.push(path), refresh() {} }),
    usePathname: () => "/onboarding/stripe",
  },
});

// PostHog reads it as it loads; the DOM of the tests keeps it on `window` only.
Object.defineProperty(globalThis, "location", { value: window.location, configurable: true });

const words = messages.onboarding.stripe;
const processors = messages.dashboard.settings.payments.processors;

const processor = (key: StoreProcessor["key"], name: string): StoreProcessor => ({
  key,
  name,
  chargesCurrency: true,
  opensInCountry: true,
  connection: null,
});
const servicesFor = (list: StoreProcessor[], stripeOffered: boolean) =>
  paymentServices(
    {
      chosen: "stripe_connect",
      chosenForDeposits: null,
      currency: "EUR",
      canConnect: true,
      processors: list,
    },
    { stripeOffered },
  );
const FRANCE = servicesFor([processor("mollie", "Mollie"), processor("sumup", "SumUp")], true);
const INDIA = servicesFor([processor("razorpay", "Razorpay")], false);

let unmount = () => {};
afterEach(() => {
  unmount();
  visited.length = 0;
});

const render = async (services: PaymentService[], instructions = "") => {
  const calls = controlledRpc({
    getDraft: { store: null, branding: null, stripe: null },
    connect: { status: "ready", mode: "live" },
    completeOnboarding: { success: true },
    updatePaymentInstructions: { instructions: {}, links: {} },
  });
  const { OnboardingPaymentClientPage } = await import("./payment-client-page");
  const { PaymentModePanel } = await import("../_components/payment-mode-panel");
  const { OnboardingPreviewProvider } = await import("../_lib/preview-context");
  const { OnboardingStepsProvider } = await import("../_lib/steps-context");
  const { getOnboardingSteps } = await import("../_lib/steps");
  ({ unmount } = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <QueryClientProvider
          // Nothing kept after a call: a timer would hold the test process open.
          client={
            new QueryClient({
              defaultOptions: { queries: { gcTime: 0 }, mutations: { gcTime: 0 } },
            })
          }
        >
          <KeyboardShortcutsProvider initialShortcuts={{}}>
            <OnboardingStepsProvider
              steps={getOnboardingSteps({
                needsReeentIntro: false,
                needsProfile: false,
                needsSource: true,
              })}
            >
              <OnboardingPreviewProvider>
                <OnboardingPaymentClientPage
                  services={services}
                  storeUrl="https://shop.louez.test"
                  instructions={instructions}
                />
                <PaymentModePanel fromReeent={false} />
              </OnboardingPreviewProvider>
            </OnboardingStepsProvider>
          </KeyboardShortcutsProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  ));
  await settle();
  return async (endpoint: string) => {
    const sent = await calls.find((call) => call.endpoint === endpoint)?.sent;
    return sent ? JSON.parse(sent.slice(sent.indexOf(" ") + 1)).json : null;
  };
};

const text = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";
const named = (message: string, name: string) => message.replaceAll("{name}", name);
const press = async (label: string) => {
  const element = [...document.querySelectorAll<HTMLElement>("button, label")].find((candidate) =>
    candidate.textContent?.includes(label),
  );
  assert.ok(element, `${label} in: ${text()}`);
  pointerClick(element);
  await settle();
};

test("where Stripe serves, it is taken without asking, and one line changes it", async () => {
  await render(FRANCE);
  // Nothing to choose: the others wait behind the line.
  assert.ok(text().includes(named(words.service.line, "Stripe")));
  for (const name of ["Mollie", "SumUp"]) assert.ok(!text().includes(name), name);

  await press(words.service.change);
  assert.ok(text().includes(named(words.service.dialogDescription, "Stripe")));
  await press("Mollie");
  assert.ok(text().includes(named(words.service.line, "Mollie")));
  assert.ok(text().includes(named(words.panel.payment.aboutTitle, "Mollie")));
});

test("where one service serves, nothing is asked, and it is connected in the step", async () => {
  const input = await render(INDIA);
  assert.ok(!text().includes("Stripe"), text());
  assert.ok(!text().includes(words.service.change));
  assert.ok(!text().includes(named(words.service.line, "Razorpay")));
  // Razorpay holds nothing: the deposit is said to be paid, never blocked.
  assert.ok(text().includes(words.panel.payment.mockDepositPaid));
  assert.ok(!text().includes(words.panel.payment.mockDeposit));

  await press(messages.dashboard.home.path.steps.payments.title);
  // An owner with no account there yet is sent to open one first.
  const account = [...document.querySelectorAll<HTMLAnchorElement>("a")].find((link) =>
    link.textContent?.includes(named(processors.setup.createAccount, "Razorpay")),
  );
  assert.equal(account?.href, "https://dashboard.razorpay.com/signup");
  const field = (name: string) => {
    const element = document.querySelector<HTMLInputElement>(`[name="credentials.${name}"]`);
    assert.ok(element, name);
    return element;
  };
  typeInto(field("keyId"), "rzp_live_AbCdEf123456");
  typeInto(field("keySecret"), "AbCdEf1234567890AbCd");
  await settle();
  const connect = [...document.querySelectorAll<HTMLElement>('button[type="submit"]')].find(
    (button) => button.textContent?.includes(named(processors.connectName, "Razorpay")),
  );
  assert.ok(connect);
  pointerClick(connect);
  await settle();
  await settle();
  assert.equal((await input("connect"))?.processor, "razorpay");
  assert.deepEqual(await input("completeOnboarding"), { reservationMode: "payment" });
  assert.deepEqual(visited, ["/onboarding/source"]);
});

test("where nothing serves, the store takes requests and says how it is paid", async () => {
  const input = await render([]);
  assert.ok(text().includes(words.noService.title));
  assert.ok(!text().includes(words.paymentMode), text());
  assert.ok(!text().includes("Stripe"), text());
  assert.ok(!text().includes(words.panel.request.switchNote));

  const field = document.querySelector<HTMLInputElement>('[name="instructions"]');
  assert.ok(field);
  typeInto(field, "Cash at pickup");
  await settle();
  await press(messages.common.next);
  await settle();
  assert.deepEqual(await input("updatePaymentInstructions"), { text: "Cash at pickup" });
  assert.deepEqual(await input("completeOnboarding"), { reservationMode: "request" });
  assert.deepEqual(visited, ["/onboarding/source"]);
});
