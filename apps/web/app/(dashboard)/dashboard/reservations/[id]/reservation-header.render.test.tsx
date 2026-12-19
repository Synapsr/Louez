import "@/lib/testing/install-dom";
// Before the header, whose test badge builds the oRPC client with the `fetch` it finds.
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, type ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// A reservation's header: the way back, the number (a click copies it), then
// Edit and the contract with their keys, and the Actions menu, whose entries
// the page builds (a disabled one says why).

// A `next/link` schedules its prefetch on `self`.
Object.assign(globalThis, { self: window, location: window.location });

// The store has no test reservation: no "Test" badge.
setFetchHandler(
  async () =>
    new Response(JSON.stringify({ json: { reservation: null } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
);

const loadHeader = () => import("./reservation-header");

const words = messages.dashboard.reservations;
const SHORTCUTS = {
  transition: "⌘ ↵",
  recordPayment: "P",
  edit: "E",
  contract: "C",
  actions: ".",
  next: "J",
  previous: "K",
  history: "H",
};

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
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
            readOnly={false}
            backHref="/dashboard/reservations?status=confirmed"
            canEdit
            onEdit={() => {}}
            showContract
            onDownloadContract={() => {}}
            menuGroups={[]}
            phoneMenuGroups={[]}
            menuOpen={false}
            onMenuOpenChange={() => {}}
            phoneMenuOpen={false}
            onPhoneMenuOpenChange={() => {}}
            shortcuts={SHORTCUTS}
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

/** The desktop action bar's buttons, by their words (the key cap included), in order. */
const barButtons = (container: HTMLElement) => {
  const trigger = container.querySelector<HTMLElement>(
    '[data-attr="reservation-detail.header-more-actions"]',
  );
  assert.ok(trigger, "the Actions button");
  return [...(trigger.parentElement?.querySelectorAll<HTMLButtonElement>(":scope > button") ?? [])];
};
const label = (button: HTMLElement) => button.textContent?.replace(/\s+/g, " ").trim();

test("Edit, then the contract, then Actions, each with its key", async () => {
  let edits = 0;
  const container = await render({ onEdit: () => edits++ });
  assert.deepEqual(barButtons(container).map(label), [
    `${words.edit.button}E`,
    `${words.actions.downloadContract}C`,
    `${messages.common.actions}.`,
  ]);
  act(() => barButtons(container)[0]?.click());
  assert.equal(edits, 1);
});

test("no Edit when the reservation cannot be edited, no contract on a request", async () => {
  const container = await render({ canEdit: false, showContract: false });
  assert.deepEqual(barButtons(container).map(label), [`${messages.common.actions}.`]);
});

test("a read-only preview shows the inactive edit shortcut", async () => {
  let edits = 0;
  const container = await render({ readOnly: true, canEdit: false, onEdit: () => edits++ });
  const button = container.querySelector<HTMLButtonElement>(
    '[data-attr="reservation-detail.header-edit"]',
  );
  assert.ok(button?.disabled);
  assert.equal(label(button), `${words.edit.button}E`);
  act(() => button.click());
  assert.equal(edits, 0);
});

test("a landing demo's e-mail window gets its header button and its demo target", async () => {
  const container = await render({ onPreviewEmail: () => {} });
  const button = container.querySelector('[data-demo-target="reservation-preview-email"]');
  assert.ok(button);
  assert.equal(label(button as HTMLElement), words.actions.sendEmail);
  assert.ok(container.querySelector('[data-demo-target="download-contract"]'));
});

test("the way back leads to the list, the number copies itself, no queue row", async () => {
  const container = await render();
  const back = container.querySelector<HTMLElement>('[data-attr="reservation-detail.back"]');
  assert.equal(back?.getAttribute("href"), "/dashboard/reservations?status=confirmed");
  assert.equal(back?.getAttribute("aria-label"), words.counter.queue.back);
  const copy = container.querySelector<HTMLElement>('[data-attr="reservation-detail.copy-number"]');
  assert.equal(copy?.closest("h1")?.textContent, "#R203106-0042");
  assert.equal(container.querySelector('[data-attr^="reservation-detail.queue-"]'), null);
});

test("the menu lists the page's entries; a disabled one says why and runs nothing", async () => {
  let printed = 0;
  let archived = 0;
  await render({
    menuOpen: true,
    menuGroups: [
      {
        id: "papers",
        entries: [
          { id: "print", label: "Print preparation sheet", onSelect: () => printed++ },
          {
            id: "archive",
            label: words.archive.action,
            disabledReason: words.counter.disabled.notArchivable,
            onSelect: () => archived++,
          },
        ],
      },
    ],
  });
  await settle();
  const items = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const print = items.find((item) => item.textContent?.includes("Print preparation sheet"));
  const archive = items.find((item) => item.textContent?.includes(words.archive.action));
  assert.ok(print && archive);
  assert.ok(archive.textContent?.includes(words.counter.disabled.notArchivable));
  assert.equal(archive.getAttribute("data-attr"), "reservation-detail.menu-archive");
  act(() => archive.click());
  act(() => print.click());
  assert.equal(archived, 0);
  assert.equal(printed, 1);
});
