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
// pickup or the return can go on, with the customer's signature when the
// store requires one, as the wizard asks it. The mutations are replaced,
// and the signature pad by a button that signs.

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
const signatures: unknown[] = [];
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
      sign: () => ({
        mutationFn: async (input: unknown) => {
          signatures.push(input);
          return { ok: true };
        },
      }),
    },
  },
});
mock.module(new URL("./signature-pad.tsx", import.meta.url).href, {
  namedExports: {
    SignaturePad: ({ onChange }: { onChange: (signature: string | null) => void }) => (
      <button type="button" onClick={() => onChange("data:image/png;base64,signed")}>
        sign here
      </button>
    ),
  },
});

// Loaded once the mutations are replaced.
const loadFinish = () => import("./inspection-draft-finish");

const words = messages.dashboard.settings.inspection;

let toasts: Array<{ title?: unknown; type?: unknown }>;
beforeEach(() => {
  completions.length = 0;
  signatures.length = 0;
  completionRefusal = null;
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

const render = async ({ requireSignature = false }: { requireSignature?: boolean } = {}) => {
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
          requireSignature={requireSignature}
          customerName="Ada Lovelace"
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
});

test("a refused completion says so and leaves the page as it was", async () => {
  completionRefusal = new Error("errors.inspectionAlreadyCompleted");
  await render();
  await finish();
  assert.ok(toasts.some((toast) => toast.title === words.wizard.inspectionError));
  assert.equal(refreshes, 0);
});

test("a store that requires the customer's signature gets it before the draft is finished", async () => {
  await render({ requireSignature: true });
  assert.equal(finishButton()?.disabled, true, "nothing is finished unsigned");
  assert.deepEqual(completions, []);

  const pad = [...document.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === "sign here",
  );
  assert.ok(pad);
  await act(async () => {
    pad.click();
  });
  await settle();
  assert.equal(finishButton()?.disabled, false);
  await finish();
  assert.equal(completions.length, 1);
  assert.deepEqual(signatures, [
    { inspectionId: "ins_draft", customerSignature: "data:image/png;base64,signed" },
  ]);
  assert.ok(toasts.some((toast) => toast.title === words.wizard.inspectionComplete));
});

test("without the store's requirement, no signature is asked or sent", async () => {
  await render();
  assert.equal(
    [...document.querySelectorAll("button")].some(
      (button) => button.textContent?.trim() === "sign here",
    ),
    false,
  );
  await finish();
  assert.deepEqual(signatures, []);
});
