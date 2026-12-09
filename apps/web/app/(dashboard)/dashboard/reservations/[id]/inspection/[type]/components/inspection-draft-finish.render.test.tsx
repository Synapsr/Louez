import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { toastManager } from "@louez/ui";

import { mount, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

// A draft inspection, started and never finished, counts for nothing where the
// store requires inspections: its page finishes it as it stands, so the
// pickup or the return can go on. The server action is replaced.

let refreshes = 0;
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({
      refresh: () => {
        refreshes += 1;
      },
    }),
  },
});

const completions: Array<[string, unknown]> = [];
let completionAnswer: { success?: boolean; error?: string } = { success: true };
mock.module(new URL("../../actions.ts", import.meta.url).href, {
  namedExports: {
    completeInspection: async (inspectionId: string, data: unknown) => {
      completions.push([inspectionId, data]);
      return completionAnswer;
    },
  },
});

// Loaded once the action is replaced.
const loadFinish = () => import("./inspection-draft-finish");

const words = messages.dashboard.settings.inspection;

let toasts: Array<{ title?: unknown; type?: unknown }>;
beforeEach(() => {
  completions.length = 0;
  completionAnswer = { success: true };
  refreshes = 0;
  toasts = [];
  mock.method(toastManager, "add", (toast: { title?: unknown; type?: unknown }) => {
    toasts.push(toast);
    return "toast";
  });
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  mock.restoreAll();
});

const render = async () => {
  const { InspectionDraftFinish } = await loadFinish();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const mounted = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <InspectionDraftFinish
          inspectionId="ins_draft"
          reservationId="res_draft"
          notes="Scratch on the hull"
          hasDamage
          damageDescription="Scratch on the hull"
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  unmount = mounted.unmount;
  await settle();
};

const finishButton = () =>
  [...document.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === words.draft.finish,
  );
const finish = async () => {
  const button = finishButton();
  assert.ok(button, "the draft offers to finish it");
  await act(async () => {
    button.click();
  });
  await settle();
};

test("a draft says it does not count yet, and finishing it completes it as it stands", async () => {
  await render();
  assert.ok(document.body.textContent?.includes(words.draft.title));
  await finish();
  assert.deepEqual(completions, [
    [
      "ins_draft",
      {
        notes: "Scratch on the hull",
        hasDamage: true,
        damageDescription: "Scratch on the hull",
        estimatedDamageCost: null,
      },
    ],
  ]);
  assert.ok(toasts.some((toast) => toast.title === words.wizard.inspectionComplete));
  assert.equal(refreshes, 1, "the page reads the finished inspection");
});

test("a refused completion says so and leaves the page as it was", async () => {
  completionAnswer = { error: "errors.inspectionAlreadyCompleted" };
  await render();
  await finish();
  assert.ok(toasts.some((toast) => toast.title === words.wizard.inspectionError));
  assert.equal(refreshes, 0);
});
