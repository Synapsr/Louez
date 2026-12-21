import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import type { ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { mount, pointerClick, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

// The account deletion page stands outside the dashboard: whoever has no
// store yet, or cannot reach the dashboard, still finds how to delete the
// account, what goes and what stays, and the deletion itself once signed in.

mock.module("next/link", {
  defaultExport: (props: ComponentProps<"a">) => <a {...props} />,
});
mock.module("@louez/auth/client", {
  namedExports: { authClient: { deleteUser: async () => ({ data: {}, error: null }) } },
});
// Loads the analytics libraries, which want a real browser; nothing is deleted here.
mock.module("@/lib/account-deletion/browser-cleanup", {
  namedExports: { clearAccountDeletionBrowserState: () => {} },
});

const page = messages.legalPages.accountDeletion;
const dialog = messages.dashboard.settings.accountSettings.accountDeletion;
const deleteLabel = messages.dashboard.settings.accountSettings.deleteAccount;

let AccountDeletionGuide: typeof import("./account-deletion-guide").AccountDeletionGuide;
let ACCOUNT_DELETION_SIGN_IN_HREF: string;

before(async () => {
  ({ AccountDeletionGuide, ACCOUNT_DELETION_SIGN_IN_HREF } =
    await import("./account-deletion-guide"));
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const render = (props: ComponentProps<typeof AccountDeletionGuide>) => {
  const view = mount(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } })}
    >
      <NextIntlClientProvider locale="en" messages={messages} timeZone="Europe/Paris">
        <AccountDeletionGuide {...props} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  return view.container;
};

const buttonNamed = (root: ParentNode, label: string) =>
  Array.from(root.querySelectorAll("button")).find((button) => button.textContent === label);

test("signed out, the page explains the deletion and leads to the sign-in", () => {
  const page$ = render({ account: null, verification: "email" });
  const text = page$.textContent ?? "";

  assert.ok(text.includes(page.signInPrompt));
  assert.ok(text.includes(page.howEmail));
  assert.equal(text.includes(page.howPassword), false);
  // What is kept, and for how long, is on the page for anyone.
  assert.ok(text.includes(page.keptBilling));
  assert.ok(text.includes(page.keptBackups));
  const signIn = Array.from(page$.querySelectorAll("a")).find(
    (link) => link.textContent === page.signIn,
  );
  assert.equal(signIn?.getAttribute("href"), ACCOUNT_DELETION_SIGN_IN_HREF);
  assert.equal(buttonNamed(page$, deleteLabel), undefined);
});

test("signed in, the account is named and its deletion starts here", async () => {
  const page$ = render({
    account: {
      email: "owner@example.com",
      preview: {
        status: "ready",
        email: "owner@example.com",
        stores: [],
        membershipsToLeave: 0,
        legalRecordsToRetain: 0,
        businessDocumentsToDelete: 0,
        googleCalendarConnected: false,
      },
    },
    verification: "password",
  });

  assert.ok(page$.textContent?.includes("Signed in as owner@example.com."));
  assert.ok(page$.textContent?.includes(page.howPassword));
  const trigger = buttonNamed(page$, deleteLabel);
  assert.ok(trigger);
  pointerClick(trigger);
  await settle();
  const opened = document.querySelector('[role="dialog"]');
  assert.ok(opened?.textContent?.includes(dialog.reasonTitle));
});

test("an owner of a shared store gets each store's team and the way to transfer it", async () => {
  const page$ = render({
    account: {
      email: "owner@example.com",
      preview: {
        status: "blocked",
        reason: "shared-store",
        stores: [{ id: "store_1", name: "Bike Hire", otherMemberCount: 2 }],
      },
    },
    verification: "email",
    transferOwnership: true,
  });

  const trigger = buttonNamed(page$, deleteLabel);
  assert.ok(trigger);
  pointerClick(trigger);
  await settle();
  const opened = document.querySelector('[role="dialog"]');
  assert.ok(opened);
  const links = Array.from(opened.querySelectorAll("a"));
  const team = links.find((link) => link.textContent === dialog.blockedOpenTeam);
  assert.ok(team?.getAttribute("href")?.startsWith("/dashboard/team?"));
  assert.ok(team?.getAttribute("href")?.includes("store=store_1"));
  const transfer = links.find((link) =>
    link.getAttribute("href")?.startsWith(`mailto:${messages.legalPages.contactEmail}`),
  );
  assert.ok(transfer);
  assert.ok(opened.textContent?.includes(dialog.blockedThen));
});

test("a self-hosted instance names no address to transfer a store", async () => {
  const page$ = render({
    account: {
      email: "owner@example.com",
      preview: {
        status: "blocked",
        reason: "shared-store",
        stores: [{ id: "store_1", name: "Bike Hire", otherMemberCount: 2 }],
      },
    },
    verification: "password",
  });

  const trigger = buttonNamed(page$, deleteLabel);
  assert.ok(trigger);
  pointerClick(trigger);
  await settle();
  const opened = document.querySelector('[role="dialog"]');
  assert.ok(opened);
  assert.ok(opened.textContent?.includes(dialog.blockedOpenTeam));
  assert.equal(opened.querySelector('a[href^="mailto:"]'), null);
  assert.ok(opened.textContent?.includes(dialog.blockedThen));
});
