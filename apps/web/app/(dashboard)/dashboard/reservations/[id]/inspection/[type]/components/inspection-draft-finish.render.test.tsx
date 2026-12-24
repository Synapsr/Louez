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
// pickup or the return can go on. The customer signs the finished report
// through a signing link, never on this card. The mutation is replaced.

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

const completions: unknown[] = [];
let completionRefusal: Error | null = null;
mock.module("@/lib/queries/inspections.queries", {
  namedExports: {
    inspectionsMutations: {
      complete: () => ({
        mutationFn: async (input: unknown) => {
          completions.push(input);
          if (completionRefusal) throw completionRefusal;
          return { repairDowntimeSuggestion: null };
        },
      }),
    },
  },
});

// Loaded once the mutations are replaced.
const loadFinish = () => import("./inspection-draft-finish");

const words = messages.dashboard.settings.inspection;

let toasts: Array<{ title?: unknown; type?: unknown }>;
beforeEach(() => {
  completions.length = 0;
  completionRefusal = null;
  refreshes = 0;
  completed = 0;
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

let completed = 0;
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
          onCompleted={() => {
            completed += 1;
          }}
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
    {
      inspectionId: "ins_draft",
      notes: "Scratch on the hull",
      hasDamage: true,
      damageDescription: "Scratch on the hull",
      estimatedDamageCost: null,
    },
  ]);
  assert.ok(toasts.some((toast) => toast.title === words.wizard.inspectionComplete));
  assert.equal(refreshes, 1, "the page reads the finished inspection");
  assert.equal(completed, 1, "the page goes on, to the signature when the store asks for it");
});

test("a refused completion says so and leaves the page as it was", async () => {
  completionRefusal = new Error("errors.inspectionAlreadyCompleted");
  await render();
  await finish();
  assert.ok(toasts.some((toast) => toast.title === words.wizard.inspectionError));
  assert.equal(refreshes, 0);
  assert.equal(completed, 0);
});
