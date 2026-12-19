import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { act, type ComponentProps } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { UiLabelsProvider } from "@louez/ui";

import { mount, pointerClick, pressKey, settle } from "@/lib/testing/dom";
import { getWhatsNewDetailHref, V3_RELEASE } from "@/lib/whats-new.constants";
import messages from "@/messages/fr.json";

import { V3_WELCOME_NOTICE_ID } from "./util.v3-welcome";

const dismiss = mock.fn(async (_input: { noticeId: string }) => ({}));
mock.module("@/lib/queries/account.queries", {
  namedExports: { accountMutations: { dismissNotice: () => ({ mutationFn: dismiss }) } },
});
mock.module("next/link", {
  defaultExport: (props: ComponentProps<"a">) => <a {...props} />,
});

let unmount = () => {};
afterEach(() => {
  unmount();
  document.body.innerHTML = "";
  dismiss.mock.resetCalls();
});

const renderWelcome = async (replay = false) => {
  const { V3WelcomeDialog } = await import("./v3-welcome-dialog");
  const view = mount(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } })}
    >
      <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
        <UiLabelsProvider labels={{ close: messages.common.close }}>
          <V3WelcomeDialog replay={replay} />
        </UiLabelsProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  await settle();
  return document.querySelector('[role="dialog"]');
};

const { v3Welcome, sidebar, navigation } = messages.dashboard;

const buttonFor = (dialog: Element, label: string) => {
  const button = Array.from(dialog.querySelectorAll("button")).find(
    (element) => element.textContent === label || element.getAttribute("aria-label") === label,
  );
  assert.ok(button, label);
  return button;
};

const clickButton = async (dialog: Element, label: string) => {
  pointerClick(buttonFor(dialog, label));
  await settle();
};

test("the three screens explain the day, booking and help before finishing", async () => {
  const dialog = await renderWelcome();
  assert.ok(dialog);
  assert.ok(dialog.textContent.includes(v3Welcome.title));
  assert.ok(dialog.textContent.includes(v3Welcome.intro));
  assert.equal(dialog.querySelector("a"), null);
  assert.equal(dialog.textContent.includes(v3Welcome.problem), false);
  await clickButton(dialog, messages.common.next);
  assert.ok(dialog.textContent.includes(v3Welcome.bookingTitle));
  assert.ok(dialog.textContent.includes(messages.dashboard.home.header.cta.addReservation));
  assert.equal(dialog.textContent.includes(v3Welcome.intro), false);
  await clickButton(dialog, messages.common.previous);
  assert.ok(dialog.textContent.includes(v3Welcome.title));
  assert.equal(document.activeElement, buttonFor(dialog, messages.common.next));
  await clickButton(dialog, messages.common.next);
  await clickButton(dialog, messages.common.next);
  assert.ok(dialog.textContent.includes(v3Welcome.problem));
  assert.ok(dialog.textContent.includes(sidebar.help));
  assert.ok(dialog.textContent.includes(navigation.menu));
  assert.equal(
    dialog.querySelector("a")?.getAttribute("href"),
    getWhatsNewDetailHref(V3_RELEASE.id),
  );
  assert.equal(dismiss.mock.callCount(), 0);

  await clickButton(dialog, v3Welcome.finish);
  assert.equal(dismiss.mock.callCount(), 1);
  assert.deepEqual(dismiss.mock.calls[0].arguments[0], { noticeId: V3_WELCOME_NOTICE_ID });
});

test("arrow keys stop at both ends and never mark the presentation as read", async () => {
  const dialog = await renderWelcome();
  assert.ok(dialog);
  const primary = buttonFor(dialog, messages.common.next);
  for (const [key, title] of [
    ["ArrowLeft", v3Welcome.title],
    ["ArrowRight", v3Welcome.bookingTitle],
    ["ArrowRight", v3Welcome.problem],
    ["ArrowRight", v3Welcome.problem],
    ["ArrowLeft", v3Welcome.bookingTitle],
  ]) {
    pressKey(primary, key);
    await settle();
    assert.equal(dialog.querySelector('[data-slot="dialog-title"]')?.textContent, title);
  }
  assert.equal(dismiss.mock.callCount(), 0);
});

test("only deliberate horizontal swipes change the screen", async () => {
  const dialog = await renderWelcome();
  assert.ok(dialog);
  const header = dialog.querySelector('[data-slot="dialog-header"]');
  assert.ok(header);
  const swipe = async (x: number, y: number) => {
    act(() => {
      header.dispatchEvent(
        Object.assign(new window.Event("touchstart", { bubbles: true }), {
          touches: [{ identifier: 1, clientX: 120, clientY: 120 }],
        }),
      );
      header.dispatchEvent(
        Object.assign(new window.Event("touchend", { bubbles: true }), {
          changedTouches: [{ identifier: 1, clientX: 120 + x, clientY: 120 + y }],
        }),
      );
    });
    await settle();
  };
  await swipe(-20, 0);
  await swipe(-60, 90);
  assert.ok(dialog.textContent.includes(v3Welcome.title));
  await swipe(-100, 4);
  assert.ok(dialog.textContent.includes(v3Welcome.bookingTitle));
  await swipe(100, 0);
  assert.ok(dialog.textContent.includes(v3Welcome.title));
  assert.equal(dismiss.mock.callCount(), 0);
});

test("closing midway from the header dismisses the notice once", async () => {
  const dialog = await renderWelcome();
  assert.ok(dialog);
  await clickButton(dialog, messages.common.next);
  assert.ok(buttonFor(dialog, messages.common.close).closest('[data-slot="dialog-header"]'));
  await clickButton(dialog, messages.common.close);
  assert.equal(dismiss.mock.callCount(), 1);
  assert.deepEqual(dismiss.mock.calls[0].arguments[0], { noticeId: V3_WELCOME_NOTICE_ID });
});

test("opening the announcement from the last screen also dismisses the notice", async () => {
  const dialog = await renderWelcome();
  assert.ok(dialog);
  await clickButton(dialog, messages.common.next);
  await clickButton(dialog, messages.common.next);
  const link = dialog.querySelector("a");
  assert.ok(link);
  link.addEventListener("click", (event) => event.preventDefault());
  pointerClick(link);
  await settle();
  assert.equal(dismiss.mock.callCount(), 1);
});

test("another active dialog gets priority without dismissing the welcome", async () => {
  document.body.innerHTML = '<div role="alertdialog"></div>';
  assert.equal(await renderWelcome(), null);
  assert.equal(dismiss.mock.callCount(), 0);
});

test("the staging replay links to the real announcement without changing the notice", async () => {
  const dialog = await renderWelcome(true);
  assert.ok(dialog);
  await clickButton(dialog, messages.common.next);
  await clickButton(dialog, messages.common.next);
  assert.equal(
    dialog.querySelector("a")?.getAttribute("href"),
    getWhatsNewDetailHref(V3_RELEASE.id),
  );
  await clickButton(dialog, v3Welcome.finish);
  unmount();
  const reopened = await renderWelcome(true);
  assert.ok(reopened);
  assert.notEqual(reopened, dialog);
  assert.ok(reopened.textContent.includes(messages.dashboard.v3Welcome.title));
  await clickButton(reopened, messages.common.close);
  assert.equal(dismiss.mock.callCount(), 0);
});
