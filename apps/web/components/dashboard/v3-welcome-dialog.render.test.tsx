import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import type { ComponentProps } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { UiLabelsProvider } from "@louez/ui";

import { mount, pointerClick, settle } from "@/lib/testing/dom";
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

const renderWelcome = async () => {
  const { V3WelcomeDialog } = await import("./v3-welcome-dialog");
  const view = mount(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } })}
    >
      <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
        <UiLabelsProvider labels={{ close: messages.common.close }}>
          <V3WelcomeDialog />
        </UiLabelsProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  await settle();
  return document.querySelector('[role="dialog"]');
};

test("the first visit points to support and only dismisses the notice on close", async () => {
  const dialog = await renderWelcome();
  const { v3Welcome, sidebar, navigation } = messages.dashboard;
  assert.ok(dialog);
  assert.ok(dialog.textContent.includes(v3Welcome.title));
  assert.ok(dialog.textContent.includes(sidebar.help));
  assert.ok(dialog.textContent.includes(navigation.menu));
  assert.equal(
    dialog.querySelector("a")?.getAttribute("href"),
    getWhatsNewDetailHref(V3_RELEASE.id),
  );
  assert.equal(dismiss.mock.callCount(), 0);

  const button = Array.from(dialog.querySelectorAll("button")).find(
    (element) => element.textContent === v3Welcome.continue,
  );
  assert.ok(button);
  pointerClick(button);
  await settle();
  assert.equal(dismiss.mock.callCount(), 1);
  assert.deepEqual(dismiss.mock.calls[0].arguments[0], { noticeId: V3_WELCOME_NOTICE_ID });
});

test("the close button scrolls with the header and also dismisses the notice", async () => {
  const dialog = await renderWelcome();
  const close = dialog?.querySelector<HTMLButtonElement>(
    `[data-slot="dialog-header"] button[aria-label="${messages.common.close}"]`,
  );
  assert.ok(close);
  pointerClick(close);
  await settle();
  assert.equal(dismiss.mock.callCount(), 1);
  assert.deepEqual(dismiss.mock.calls[0].arguments[0], { noticeId: V3_WELCOME_NOTICE_ID });
});

test("another active dialog gets priority without dismissing the welcome", async () => {
  document.body.innerHTML = '<div role="alertdialog"></div>';
  assert.equal(await renderWelcome(), null);
  assert.equal(dismiss.mock.callCount(), 0);
});
