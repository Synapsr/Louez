import "@/lib/testing/install-dom";
// Before the panel, which builds the oRPC client with the `fetch` it finds.
import { rpcAnswer, setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, pointerClick, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { StoreProcessor } from "../../util.payment-processors";

// One processor's page: the steps that connect it, in order, what the store does
// differently there, then its account. A key is sent whole, once, and only when it looks
// like one.

let refreshed = 0;
mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ refresh: () => (refreshed += 1) }) },
});
const sent: Array<{ url: string; body: string }> = [];
setFetchHandler(async (request) => {
  sent.push({ url: request.url, body: await request.text() });
  return rpcAnswer({ status: "ready", mode: "live" });
});

const words = messages.dashboard.settings.payments.processors;
const KEY = "live_dHar4XY7LxsDOtmnkVtjNVWXLSlXsM";
const MOLLIE: StoreProcessor = {
  key: "mollie",
  name: "Mollie",
  chargesCurrency: true,
  opensInCountry: true,
  connection: null,
};
const CONNECTION = {
  mode: "live" as const,
  accountName: "Ar Mor",
  keyHint: "live_…lXsM",
  refused: false,
  pageRefused: false,
};

let unmount = () => {};
afterEach(() => {
  unmount();
  sent.length = 0;
  refreshed = 0;
});

const render = async (
  patch: Partial<StoreProcessor> = {},
  options: {
    use?: "payments" | "deposits";
    inUse?: boolean;
    canConnect?: boolean;
    billed?: boolean;
  } = {},
) => {
  const { ProcessorPanel } = await import("./processor-panel");
  // One at a time: a second render in a test replaces the first.
  unmount();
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
          client={new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } })}
        >
          <KeyboardShortcutsProvider initialShortcuts={{}}>
            <ProcessorPanel
              processor={{ ...MOLLIE, ...patch }}
              use={options.use ?? "payments"}
              inUse={options.inUse ?? false}
              currency="EUR"
              canConnect={options.canConnect ?? true}
              storeUrl="https://shop.louez.test"
              billed={options.billed ?? true}
            />
          </KeyboardShortcutsProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  ));
  await settle();
};

const text = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";
const named = (message: string, name = "Mollie") => message.replaceAll("{name}", name);
const button = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("button, a")].find((element) =>
    element.textContent?.includes(label),
  );
const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`[name="credentials.${name}"]`);
const press = async (label: string) => {
  const element = button(label);
  assert.ok(element, label);
  pointerClick(element);
  await settle();
};

test("the steps, in order: the account there, the shop to declare, its key page, the key", async () => {
  await render();
  const steps = [...document.querySelectorAll("ol > li")].map((step) => step.textContent ?? "");
  assert.equal(steps.length, 4);
  assert.equal(
    button(named(words.setup.createAccount))?.getAttribute("href"),
    "https://my.mollie.com/dashboard/signup",
  );
  assert.ok(steps[1]?.includes("https://shop.louez.test"));
  assert.ok(steps[2]?.includes("Developers → API keys"));
  const link = button(named(words.setup.openKeyPage));
  assert.equal(
    link?.getAttribute("href"),
    "https://my.mollie.com/dashboard/developers/api-access-tokens",
  );
  assert.equal(link?.getAttribute("rel"), "noopener noreferrer");
  assert.ok(steps[3]?.includes("Live API key"));
  assert.ok(field("apiKey")?.hasAttribute("data-openreplay-obscured"));
  assert.ok(text().includes(words.setup.changes.commission));
});

test("a key that is not one is refused here; a good one is sent once, and the page is read again", async () => {
  await render();
  const input = field("apiKey");
  assert.ok(input);
  typeInto(input, "not a key");
  await press(named(words.connectName));
  assert.ok(text().includes(named(words.setup.fieldInvalid)), text());
  assert.equal(sent.length, 0);

  typeInto(input, ` ${KEY} `);
  await press(named(words.connectName));
  assert.equal(sent.length, 1);
  assert.ok(sent[0]?.url.endsWith("/dashboard/paymentProcessors/connect"));
  assert.ok(sent[0]?.body.includes(KEY));
  assert.equal(refreshed, 1);
});

test("a processor with two fields asks for both, under its own words, and for no website", async () => {
  await render({ key: "paypal", name: "PayPal" }, { billed: false });
  assert.equal(document.querySelectorAll("ol > li").length, 3);
  assert.ok(field("clientId"));
  assert.ok(field("clientSecret"));
  assert.ok(text().includes("Client secret"));
  assert.ok(!text().includes(words.setup.changes.commission));
});

test("for the deposits alone, the key says so and only the deposits are spoken of", async () => {
  await render({ key: "swikly", name: "Swikly" }, { use: "deposits" });
  assert.ok(text().includes(named(words.setup.changes.deposit.imprint, "Swikly")), text());
  assert.ok(text().includes(named(words.setup.changes.checks, "Swikly")));
  assert.ok(!text().includes(words.setup.changes.commission));
  assert.ok(!text().includes(named(words.setup.changes.refunds, "Swikly")));

  const [account, key] = [field("accountId"), field("apiKey")];
  assert.ok(account && key);
  typeInto(account, "0a1b2c3d-0a1b-2c3d-4e5f-0a1b2c3d4e5f");
  typeInto(key, "api-0a1b2c3d4e5f0a1b2c3d4e5f");
  await press(named(words.connectName, "Swikly"));
  assert.equal(sent.length, 1);
  assert.ok(sent[0]?.body.includes('"use":"deposits"'), sent[0]?.body);
});

test("connected, its account comes instead of the steps, which come back to replace the key", async () => {
  await render({ connection: CONNECTION });
  assert.ok(text().includes("Ar Mor"));
  assert.ok(text().includes("live_…lXsM"));
  assert.ok(button(words.use));
  assert.equal(document.querySelector("ol"), null);
  await press(words.replaceKey);
  assert.ok(field("apiKey"));
});

test("it says when customers cannot pay there, and connects nothing it could not keep", async () => {
  await render({ connection: { ...CONNECTION, refused: true } }, { inUse: true });
  assert.ok(text().includes(named(words.refused)));

  await render({}, { canConnect: false });
  assert.ok(text().includes(words.notConfigured));
  assert.ok(button(named(words.connectName))?.hasAttribute("disabled"));

  await render({ chargesCurrency: false });
  assert.ok(text().includes(named(words.currency).replace("{currency}", "EUR")));
  assert.ok(button(named(words.connectName))?.hasAttribute("disabled"));
});
