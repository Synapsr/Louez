import "@/lib/testing/install-dom";
// Before the header, whose badges build the oRPC client with the `fetch` they find.
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { act, type ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// A reservation's header: "Edit" is a direct action, before "Send email" and "Download",
// on every screen size, and no longer in the "•••" menu. A reservation that cannot be
// edited, or a read-only one, shows no "Edit" at all.

const navigations: string[] = [];
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({
      push: (href: string) => navigations.push(href),
      back: () => {},
      refresh: () => {},
    }),
    useSearchParams: () => new URLSearchParams(),
  },
});
mock.module("@/app/(dashboard)/dashboard/reservations/actions", {
  namedExports: { generateAccessUrl: async () => ({ url: "https://louez.test/access" }) },
});
mock.module("@/lib/product-analytics/reservation-analytics-client", {
  namedExports: {
    captureReservationActionStarted: () => {},
    captureReservationActionSucceeded: () => {},
    captureReservationActionFailed: () => {},
  },
});

// The store has no test reservation: no "Test" badge.
setFetchHandler(
  async () =>
    new Response(JSON.stringify({ json: { reservation: null } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
);

// Loaded once its server parts are mocked.
const loadHeader = () => import("./reservation-header");

const words = messages.dashboard.reservations;

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  navigations.length = 0;
});

type Props = ComponentProps<Awaited<ReturnType<typeof loadHeader>>["ReservationHeader"]>;
const render = async (props: Partial<Props> = {}) => {
  const { ReservationHeader } = await loadHeader();
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
          }
        >
          <ReservationHeader
            reservationId="res_header"
            reservationNumber="R203106-0042"
            status="confirmed"
            createdAt={new Date("2031-06-01T09:00:00Z")}
            startDate={new Date("2031-06-10T09:00:00Z")}
            endDate={new Date("2031-06-12T09:00:00Z")}
            customer={{ id: "cus_header", firstName: "Ada", lastName: "Martin", email: "a@b.test" }}
            storeSlug="store"
            rentalAmount={100}
            rentalPaid={0}
            depositAmount={0}
            depositCollected={0}
            depositReturned={0}
            totalAmount={100}
            {...props}
          />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();
  return mounted.container;
};

/** The header's action bar: its buttons, by their text, in order. */
const actionButtons = (container: HTMLElement) => {
  const menuTrigger = container.querySelector<HTMLButtonElement>("button[aria-haspopup]");
  assert.ok(menuTrigger, "the ••• button");
  const bar = menuTrigger.parentElement;
  assert.ok(bar);
  return [...bar.querySelectorAll<HTMLButtonElement>(":scope > button")].filter(
    (button) => button !== menuTrigger,
  );
};
const byText = (buttons: HTMLButtonElement[], text: string) =>
  buttons.find((button) => button.textContent?.trim() === text);

const openMenu = async (container: HTMLElement) => {
  const trigger = container.querySelector<HTMLButtonElement>("button[aria-haspopup]");
  assert.ok(trigger);
  act(() => trigger.focus());
  act(() => {
    trigger.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event,
    );
    trigger.click();
  });
  await settle();
  const menu = document.querySelector<HTMLElement>('[role="menu"]');
  assert.ok(menu, "the ••• menu opened");
  return menu;
};

test("an editable reservation shows Edit first, on every screen, and not in the menu", async () => {
  const container = await render();
  const buttons = actionButtons(container);
  assert.deepEqual(
    buttons.map((button) => button.textContent?.trim()),
    [words.edit.button, words.actions.sendEmail, words.contract.download],
  );

  const edit = byText(buttons, words.edit.button);
  assert.ok(edit);
  assert.ok(!edit.className.includes("hidden"), "Edit is shown on mobile too");

  act(() => edit.click());
  assert.deepEqual(navigations, ["/dashboard/reservations/res_header/edit"]);

  const menu = await openMenu(container);
  const items = [...menu.querySelectorAll('[role="menuitem"]')].map((item) =>
    item.textContent?.trim(),
  );
  assert.ok(!items.includes(words.edit.button), "no second Edit in the menu");
  assert.ok(items.includes(words.preparationSheet.open));
});

test("Send email and Download keep their words, shown from the small breakpoint", async () => {
  const buttons = actionButtons(await render());
  for (const label of [words.actions.sendEmail, words.contract.download]) {
    const button = byText(buttons, label);
    assert.ok(button, label);
    assert.ok(button.className.includes("hidden"), `${label} is hidden on mobile`);
    assert.ok(button.className.includes("sm:flex"), `${label} is shown from sm`);
  }
});

for (const status of ["completed", "cancelled"] as const) {
  test(`a ${status} reservation shows no Edit`, async () => {
    const buttons = actionButtons(await render({ status }));
    assert.equal(byText(buttons, words.edit.button), undefined);
    assert.ok(byText(buttons, words.actions.sendEmail));
  });
}

test("a read-only reservation shows no Edit, even when its status allows it", async () => {
  const buttons = actionButtons(await render({ readOnly: true }));
  assert.equal(byText(buttons, words.edit.button), undefined);
  assert.ok(byText(buttons, words.contract.download));
});
