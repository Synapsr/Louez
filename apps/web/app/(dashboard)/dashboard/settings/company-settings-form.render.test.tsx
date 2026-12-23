import "@/lib/testing/install-dom";
// Before the form, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import type { StoreSettings } from "@louez/types";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, pointerClick, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// The company form's time zone: one of the country's, and a change asked about
// before it is saved, with what moves and what does not.

const router = { refresh: () => {}, push: () => {}, replace: () => {} };
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => router,
    usePathname: () => "/dashboard/settings/company",
    useSearchParams: () => new URLSearchParams(),
    useParams: () => ({}),
  },
});

let CompanySettingsForm: typeof import("./company-settings-form").CompanySettingsForm;
before(async () => {
  ({ CompanySettingsForm } = await import("./company-settings-form"));
});

// A finished mutation would otherwise keep the process open for five minutes.
const queryClient = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } });
let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

const renderForm = (settings: Partial<StoreSettings>, upcomingReservationCount = 3) => {
  const calls = controlledRpc({ updateCompany: {} });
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
            <CompanySettingsForm
              settings={{ reservationMode: "request", advanceNoticeMinutes: 0, ...settings }}
              storeAddress={null}
              upcomingReservationCount={upcomingReservationCount}
            />
          </KeyboardShortcutsProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  return { ...view, calls };
};

const US = { country: "US", currency: "USD", timezone: "America/New_York" };

const pageText = () => (document.body.textContent ?? "").replace(/\s+/g, " ");

const button = (name: string) => {
  const found = [...document.querySelectorAll<HTMLElement>("button")].find(
    (candidate) => candidate.textContent?.trim() === name,
  );
  assert.ok(found, `the button ${name}`);
  return found;
};

/** Opens the select that shows `current` and picks the option that says `next`. */
const choose = async (current: string, next: string) => {
  const trigger = [...document.querySelectorAll<HTMLElement>('[role="combobox"]')].find(
    (candidate) => candidate.textContent?.includes(current),
  );
  assert.ok(trigger, `the select on ${current}`);
  act(() => trigger.click());
  await settle();
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((candidate) =>
    candidate.textContent?.includes(next),
  );
  assert.ok(option, `the option ${next}`);
  act(() => option.click());
  await settle();
};

const submit = async (container: HTMLElement) => {
  act(() => container.querySelector("form")?.requestSubmit());
  await settle();
};

test("a country with one time zone shows it, with its time, and offers no choice", () => {
  const { container } = renderForm({
    country: "DE",
    currency: "EUR",
    timezone: "Europe/Berlin",
  });
  assert.match(container.textContent ?? "", /Berlin \(\d{1,2}:\d{2}\s[AP]M\)/);
  assert.equal(
    [...document.querySelectorAll('[role="combobox"]')].some((select) =>
      select.textContent?.includes("Berlin"),
    ),
    false,
  );
});

test("a new time zone is asked about before it is saved", async () => {
  const { container, calls } = renderForm(US);
  await choose("New York", "Los Angeles");
  await submit(container);

  assert.equal(calls.length, 0, "nothing is saved yet");
  const asked = pageText();
  assert.match(asked, /Change the time zone\?/);
  assert.match(asked, /Your opening hours stay the same, in local time\./);
  assert.match(asked, /Your 3 upcoming reservations keep their actual moment/);
  assert.match(asked, /The prices of existing reservations do not change\./);

  pointerClick(button("Confirm"));
  await settle();
  assert.equal(calls.length, 1);
  assert.match((await calls[0]?.sent) ?? "", /"timezone":"America\/Los_Angeles"/);
});

test("refused, the change is not saved", async () => {
  const { container, calls } = renderForm(US, 0);
  await choose("New York", "Los Angeles");
  await submit(container);
  assert.doesNotMatch(pageText(), /upcoming reservation/, "no reservation, no line about them");

  pointerClick(button("Cancel"));
  await settle();
  assert.equal(calls.length, 0);
});

test("another country shows its own time zone before it is saved", async () => {
  const { container } = renderForm(US);
  await choose("United States", "France");
  assert.match(container.textContent ?? "", /Paris \(/);
  assert.doesNotMatch(container.textContent ?? "", /New York/);
});

test("saving anything else asks nothing", async () => {
  const { container, calls } = renderForm(US);
  await choose("USD", "CAD");
  await submit(container);
  assert.equal(calls.length, 1);
  assert.doesNotMatch(pageText(), /Change the time zone\?/);
});
