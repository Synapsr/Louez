import "@/lib/testing/install-dom";
// Before the page, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { act, type ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { DashboardBreadcrumbsProvider } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { blur, focus, mount, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// A promo code runs on the store's calendar: its first and last days start at the
// store's midnight, and read as the same days, wherever the browser is.

process.env.TZ = "America/Los_Angeles";

mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
    usePathname: () => "/dashboard/settings/promo-codes",
    useSearchParams: () => new URLSearchParams(),
    useParams: () => ({}),
  },
});

let PromoCodesManager: typeof import("./promo-codes-manager").PromoCodesManager;
let PromoCodeFormDialog: typeof import("./promo-code-form").PromoCodeFormDialog;
before(async () => {
  ({ PromoCodesManager } = await import("./promo-codes-manager"));
  ({ PromoCodeFormDialog } = await import("./promo-code-form"));
});

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

type Code = ComponentProps<typeof PromoCodesManager>["codes"][number];

// 1 to 31 August 2026 in Paris.
const SUMMER: Code = {
  id: "promo_1",
  code: "SUMMER",
  description: null,
  type: "percentage",
  value: "10.00",
  minimumAmount: null,
  maxUsageCount: null,
  currentUsageCount: 0,
  startsAt: new Date("2026-07-31T22:00:00.000Z"),
  expiresAt: new Date("2026-08-30T22:00:00.000Z"),
  isActive: true,
  createdAt: new Date("2026-07-01T10:00:00.000Z"),
};

const renderAtStore = (node: React.ReactNode) => {
  const calls = controlledRpc({ create: { id: "promo_2" }, update: { ok: true } });
  const queryClient = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } });
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={queryClient}>
          <KeyboardShortcutsProvider initialShortcuts={{}}>
            <StoreProvider
              storeId="store_1"
              currency="EUR"
              storeSlug="store"
              storeName="Store"
              timezone="Europe/Paris"
            >
              <DashboardBreadcrumbsProvider>{node}</DashboardBreadcrumbsProvider>
            </StoreProvider>
          </KeyboardShortcutsProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  return { ...view, calls };
};

const field = (id: string) => {
  const input = document.querySelector<HTMLInputElement>(`input#${id}`);
  assert.ok(input, `the field ${id}`);
  return input;
};

const enter = (id: string, text: string) => {
  const input = field(id);
  focus(input);
  typeInto(input, text);
  blur(input);
};

const press = async (name: string) => {
  const button = [...document.querySelectorAll<HTMLElement>("button")].find(
    (candidate) => candidate.textContent?.trim() === name,
  );
  assert.ok(button, `the button ${name}`);
  act(() => button.click());
  await settle();
};

test("the list reads a code's dates on the store's calendar", () => {
  const { container } = renderAtStore(
    <PromoCodesManager
      codes={[SUMMER, { ...SUMMER, id: "promo_3", code: "OPEN", expiresAt: null }]}
      currency="EUR"
    />,
  );
  const text = (container.textContent ?? "").replace(/\s/g, " ");
  assert.match(text, /Aug 1 – 31, 2026/);
  assert.match(text, /From Aug 1, 2026/);
});

test("a new code starts and ends at the store's midnight", async () => {
  const { calls } = renderAtStore(
    <PromoCodeFormDialog open onOpenChange={() => {}} editingCode={null} currency="EUR" />,
  );
  enter("promo-code", "SUMMER");
  enter("promo-value", "10");
  await press("Dates");
  enter("promo-starts-at", "August 1, 2026");
  enter("promo-expires-at", "August 31, 2026");
  await press("Create code");

  assert.equal(calls[0]?.endpoint, "create");
  const sent = (await calls[0]?.sent) ?? "";
  assert.match(sent, /"startsAt":"2026-07-31T22:00:00\.000Z"/);
  assert.match(sent, /"expiresAt":"2026-08-30T22:00:00\.000Z"/);
});

test("an existing code opens on its days at the store, and saves them unchanged", async () => {
  const { calls } = renderAtStore(
    <PromoCodeFormDialog open onOpenChange={() => {}} editingCode={SUMMER} currency="EUR" />,
  );
  assert.match(field("promo-starts-at").value, /August 1st, 2026/);
  assert.match(field("promo-expires-at").value, /August 31st, 2026/);
  enter("promo-value", "15");
  await press("Save");

  assert.equal(calls[0]?.endpoint, "update");
  const sent = (await calls[0]?.sent) ?? "";
  assert.match(sent, /"startsAt":"2026-07-31T22:00:00\.000Z"/);
  assert.match(sent, /"expiresAt":"2026-08-30T22:00:00\.000Z"/);
});
