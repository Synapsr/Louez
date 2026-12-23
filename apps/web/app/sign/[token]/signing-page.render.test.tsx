import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { mount, settle } from "@/lib/testing/dom";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

// A signing link's page outside the dashboard: its layout gives the screens
// their words, in the language the customer chose, and only those. The
// customer reads the document there and picks another language from it.

mock.module("next-intl/server", {
  namedExports: {
    getLocale: async () => "de",
    getMessages: async () => de,
  },
});

const replaced: string[] = [];
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({
      replace: (href: string) => {
        replaced.push(href);
      },
      refresh: () => {},
    }),
  },
});

const PATH = "/sign/Lk7hJ2mQ9xR4tV1nB8cZ0Abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH";

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const renderPage = async () => {
  const [{ default: SigningLayout }, { SigningScreen }] = await Promise.all([
    import("../layout"),
    import("./signing-screen"),
  ]);
  const page = await SigningLayout({
    children: (
      <SigningScreen
        path={PATH}
        locale="de"
        documentType="contract"
        summary={{
          kind: "contract",
          store: { name: "Kayak Rhône", logoUrl: null },
          reservationNumber: "R-1042",
          customerName: "Lena Vogel",
          timezone: "Europe/Paris",
          startDate: new Date("2026-07-04T08:00:00Z"),
          endDate: new Date("2026-07-05T17:00:00Z"),
          currency: "EUR",
          items: [{ id: "item_1", name: "Kayak biplace", quantity: 1, totalPrice: 90 }],
          total: 90,
          deposit: 300,
        }}
      />
    ),
  });
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const mounted = mount(<QueryClientProvider client={queryClient}>{page}</QueryClientProvider>);
  unmount = mounted.unmount;
  await settle();
};

test("an active link's page speaks the customer's language, with the signing words only", async () => {
  await renderPage();
  const text = document.body.textContent ?? "";
  assert.ok(text.includes(de.signing.documents.contract), "the document's name, in German");
  assert.ok(text.includes(de.signing.reservation.replace("{number}", "R-1042")));
  assert.ok(text.includes(de.signing.submit));
  assert.ok(!text.includes(en.signing.submit), "nothing falls back to another language");
});

test("the customer picks another language: the page opens again in it", async () => {
  replaced.length = 0;
  await renderPage();
  const trigger = document.querySelector<HTMLButtonElement>(
    `button[aria-label="${de.signing.language}"]`,
  );
  assert.ok(trigger, "the page offers its languages");
  act(() => trigger.focus());
  // Enter on a focused button is its click, as a browser sends it.
  act(() => {
    trigger.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event,
    );
    trigger.click();
  });
  await settle();
  const english = [...document.querySelectorAll('[role="menuitemradio"]')].find((item) =>
    item.textContent?.includes("English"),
  );
  assert.ok(english, "English is one of them");
  await act(async () => {
    (english as HTMLElement).click();
  });
  await settle();
  assert.deepEqual(replaced, [`${PATH}?lang=en`]);
});
