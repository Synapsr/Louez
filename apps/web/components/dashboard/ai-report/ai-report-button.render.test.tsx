import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { ORPCError } from "@orpc/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import type { ReportAiContentInput } from "@louez/api/contracts/ai-content-reports";
import { toastManager } from "@louez/ui";

import { enableMockTimers, mount, tick, typeInto } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import type { AiReportTarget } from "./util.ai-report";

// The « Report » under an AI answer: it opens a dialog that asks a reason,
// sends the report with the answer's snapshot and ids, then confirms in place
// and the trigger reads « Reported ». A refused report says why and stays open.

const words = messages.dashboard.aiReport;

let sent: ReportAiContentInput[] = [];
let refuseNext: unknown = null;
mock.module("@/lib/queries/ai.queries", {
  namedExports: {
    aiMutations: {
      reportContent: () => ({
        mutationFn: async (input: ReportAiContentInput) => {
          if (refuseNext) {
            const error = refuseNext;
            refuseNext = null;
            throw error;
          }
          sent.push(input);
          return { reportId: "report_1" };
        },
      }),
    },
  },
});

let AiReportButton: typeof import("./ai-report-button").AiReportButton;
before(async () => {
  ({ AiReportButton } = await import("./ai-report-button"));
});

let unmount: (() => void) | null = null;
beforeEach(() => {
  enableMockTimers();
  sent = [];
  refuseNext = null;
});
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  mock.restoreAll();
  mock.timers.reset();
});

const ANSWER = "Your best customer this month is Ada Lovelace.";

const render = (target: AiReportTarget) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const view = mount(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <AiReportButton target={target} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  return view;
};

const trigger = () => {
  const found = document.querySelector<HTMLButtonElement>(`button[aria-label]`);
  assert.ok(found, "the report trigger");
  return found;
};
const dialogButton = (label: string) => {
  const found = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  assert.ok(found, `the ${label} button`);
  return found;
};
const reasonRadio = (label: string) => {
  const found = [...document.querySelectorAll('[role="dialog"] label')]
    .find((candidate) => candidate.textContent?.trim() === label)
    ?.querySelector<HTMLElement>('[role="radio"]');
  assert.ok(found, `the ${label} radio`);
  return found;
};
const dialogText = () =>
  document.querySelector('[role="dialog"]')?.textContent?.replace(/\s+/g, " ") ?? "";

const openDialog = async () => {
  act(() => trigger().click());
  await tick(500);
  assert.ok(dialogText().includes(words.title));
};

test("sends the reason, the comment and the answer with its ids, then confirms", async () => {
  render({
    surface: "assistant_chat",
    content: ANSWER,
    conversationId: "chat_1",
    messageId: "msg_1",
  });
  assert.equal(trigger().textContent?.trim(), words.action);
  await openDialog();

  // A reason is asked for before anything leaves.
  act(() => dialogButton(words.send).click());
  await tick(500);
  assert.deepEqual(sent, []);
  assert.ok(dialogText().includes(words.reasonRequired));

  act(() => reasonRadio(words.reasons.offensive).click());
  const comment = document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea');
  assert.ok(comment, "the comment field");
  typeInto(comment as unknown as HTMLInputElement, "  It named a customer.  ");
  act(() => dialogButton(words.send).click());
  await tick(500);

  assert.deepEqual(sent, [
    {
      surface: "assistant_chat",
      reason: "offensive",
      content: ANSWER,
      comment: "It named a customer.",
      conversationId: "chat_1",
      messageId: "msg_1",
    },
  ]);
  assert.ok(dialogText().includes(words.sentTitle));
  assert.ok(dialogText().includes(words.sentDescription));
  assert.equal(trigger().textContent?.trim(), words.reported);
  assert.equal(trigger().disabled, true, "an answer is reported once");
});

test("a photo without a comment sends its address alone, and a long answer is cut", async () => {
  render({ surface: "product_photo", content: "https://files.test/enhanced.png" });
  await openDialog();
  act(() => reasonRadio(words.reasons.inaccurate).click());
  act(() => dialogButton(words.send).click());
  await tick(500);
  assert.deepEqual(sent, [
    { surface: "product_photo", reason: "inaccurate", content: "https://files.test/enhanced.png" },
  ]);
  unmount?.();
  document.body.innerHTML = "";

  sent = [];
  render({ surface: "advisor_test", content: "a".repeat(5000) });
  await openDialog();
  act(() => reasonRadio(words.reasons.other).click());
  act(() => dialogButton(words.send).click());
  await tick(500);
  assert.equal(sent[0]?.content.length, 4000);
  assert.ok(sent[0]?.content.endsWith("…"));
});

test("a refused report says why and keeps the dialog open to try again", async () => {
  const toasts: Array<{ title?: unknown; type?: unknown }> = [];
  mock.method(toastManager, "add", (toast: { title?: unknown; type?: unknown }) => {
    toasts.push(toast);
    return "toast";
  });
  refuseNext = new ORPCError("TOO_MANY_REQUESTS", {
    message: "Too many reports from this member on this store.",
    data: { code: "AI_CONTENT_REPORT_LIMIT", i18nKey: "errors.tooManyRequests", retryable: true },
  });

  render({ surface: "assistant_chat", content: ANSWER });
  await openDialog();
  act(() => reasonRadio(words.reasons.other).click());
  act(() => dialogButton(words.send).click());
  await tick(500);

  assert.deepEqual(toasts, [{ title: messages.errors.tooManyRequests, type: "error" }]);
  assert.ok(!dialogText().includes(words.sentTitle));
  assert.equal(trigger().textContent?.trim(), words.action);
});
