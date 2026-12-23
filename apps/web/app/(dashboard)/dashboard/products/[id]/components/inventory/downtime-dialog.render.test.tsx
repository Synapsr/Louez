import "@/lib/testing/install-dom";
// Before the dialog, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { blur, focus, mount, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { ProductInventoryUnit } from "../../queries";

// A downtime is planned on the store's clock, wherever the browser is.

process.env.TZ = "America/Los_Angeles";

mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ refresh: () => {} }) },
});

let DowntimeDialog: typeof import("./downtime-dialog").DowntimeDialog;
before(async () => {
  ({ DowntimeDialog } = await import("./downtime-dialog"));
});

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

const UNIT: ProductInventoryUnit = {
  id: "unit_1",
  identifier: "BIKE-1",
  attributes: null,
  lifecycleStatus: "active",
  retiredAt: null,
  retirementReason: null,
  notes: null,
  purchasePrice: null,
  purchasedAt: null,
  currentDowntime: null,
  isBusyToday: false,
  hasConflicts: false,
};

const renderDialog = (unit: ProductInventoryUnit) => {
  const written = { downtimeId: "downtime_1", conflicts: [] };
  const calls = controlledRpc({ declareDowntime: written, updateDowntime: written });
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
          <StoreProvider
            storeId="store_1"
            currency="EUR"
            storeSlug="store"
            storeName="Store"
            timezone="Europe/Paris"
          >
            <DowntimeDialog open unit={unit} onOpenChange={() => {}} />
          </StoreProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  return calls;
};

const dateField = (id: string) => {
  const input = document.querySelector<HTMLInputElement>(`input#${id}`);
  assert.ok(input, `the field ${id}`);
  return input;
};

const enter = (id: string, text: string) => {
  const input = dateField(id);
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

test("a new downtime starts and ends at the store's time, not the browser's", async () => {
  const calls = renderDialog(UNIT);
  enter("downtime-starts-at", "August 27, 2026 at 9:00 AM");
  enter("downtime-ends-at", "August 28, 2026 at 6:00 PM");
  await press("Declare downtime");

  assert.equal(calls[0]?.endpoint, "declareDowntime");
  const sent = (await calls[0]?.sent) ?? "";
  assert.match(sent, /"startsAt":"2026-08-27T07:00:00\.000Z"/);
  assert.match(sent, /"endsAt":"2026-08-28T16:00:00\.000Z"/);
});

test("a downtime under way reads at the store's time, and keeps the end left as it was", async () => {
  const calls = renderDialog({
    ...UNIT,
    currentDowntime: {
      id: "downtime_1",
      reason: "repair",
      startsAt: new Date("2026-08-27T07:00:00.000Z"),
      endsAt: new Date("2026-08-28T16:00:00.000Z"),
      note: null,
    },
  });
  assert.equal(dateField("downtime-starts-at").value, "August 27th, 2026 at 9:00 AM");
  assert.equal(dateField("downtime-ends-at").value, "August 28th, 2026 at 6:00 PM");

  enter("downtime-starts-at", "August 27, 2026 at 11:30 AM");
  await press("Save changes");

  assert.equal(calls[0]?.endpoint, "updateDowntime");
  const sent = (await calls[0]?.sent) ?? "";
  assert.match(sent, /"startsAt":"2026-08-27T09:30:00\.000Z"/);
  assert.match(sent, /"endsAt":"2026-08-28T16:00:00\.000Z"/);
});
