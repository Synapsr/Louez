import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ORPCError } from "@orpc/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import type { ReportAiContentInput } from "@louez/api/contracts/ai-content-reports";
import { toastManager } from "@louez/ui";

import { closesChatPanel } from "@/components/dashboard/ai-chat/util.chat-dock";
import { enableMockTimers, mount, pressKey, tick, typeInto } from "@/lib/testing/dom";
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
afterEach(async () => {
  unmount?.();
  unmount = null;
  // What the unmounted dialogs left scheduled runs out before the timers are
  // reset: a frame dropped half-way stalls the next test's closing dialog.
  await tick(1000);
  document.body.innerHTML = "";
  mock.restoreAll();
  mock.timers.reset();
});

const ANSWER = "Your best customer this month is Ada Lovelace.";

const renderTree = (node: ReactNode) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const view = mount(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  return view;
};

const render = (target: AiReportTarget) => renderTree(<AiReportButton target={target} />);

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

const commentField = () => {
  const found = document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea');
  assert.ok(found, "the comment field");
  return found as unknown as HTMLInputElement;
};
const isChecked = (label: string) => reasonRadio(label).getAttribute("aria-checked") === "true";

test("cancelling drops the draft: the next opening starts a new report", async () => {
  render({ surface: "assistant_chat", content: ANSWER });
  await openDialog();
  act(() => reasonRadio(words.reasons.offensive).click());
  typeInto(commentField(), "Half a thought");
  act(() => dialogButton(words.cancel).click());
  await tick(500);
  assert.equal(document.querySelector('[role="dialog"]'), null, "the dialog closed");

  await openDialog();
  assert.equal(isChecked(words.reasons.offensive), false);
  assert.equal(commentField().value, "");
  assert.deepEqual(sent, []);
});

test("a comment over 1,000 characters never leaves", async () => {
  render({ surface: "assistant_chat", content: ANSWER });
  await openDialog();
  // The field holds 1,000 characters at most; the form's schema checks it too.
  assert.equal(commentField().maxLength, 1000);
  act(() => reasonRadio(words.reasons.other).click());
  typeInto(commentField(), "a".repeat(1001));
  act(() => dialogButton(words.send).click());
  await tick(500);
  assert.deepEqual(sent, []);
  assert.ok(!dialogText().includes(words.sentTitle));
});

test("a comment of blanks is no comment", async () => {
  render({ surface: "advisor_conversation", content: ANSWER, conversationId: "conv_1" });
  await openDialog();
  act(() => reasonRadio(words.reasons.inaccurate).click());
  typeInto(commentField(), "   \n  ");
  act(() => dialogButton(words.send).click());
  await tick(500);
  assert.deepEqual(sent, [
    {
      surface: "advisor_conversation",
      reason: "inaccurate",
      content: ANSWER,
      conversationId: "conv_1",
    },
  ]);
});

test("each photo of the viewer is its own report: the next one starts unreported", async () => {
  const photos = ["/files/s/products/a-ai.webp", "/files/s/products/b-bg.webp"];
  let show: (index: number) => void = () => {};
  const Viewer = () => {
    const [index, setIndex] = useState(0);
    show = setIndex;
    const photo = photos[index] ?? "";
    // As the photos' toolbar does (product-media-fields.tsx).
    return <AiReportButton key={photo} target={{ surface: "product_photo", content: photo }} />;
  };
  renderTree(<Viewer />);
  await openDialog();
  act(() => reasonRadio(words.reasons.offensive).click());
  act(() => dialogButton(words.send).click());
  await tick(500);
  assert.equal(trigger().textContent?.trim(), words.reported);

  act(() => show(1));
  await tick(500);
  assert.equal(trigger().textContent?.trim(), words.action);
  assert.equal(trigger().disabled, false);
});

test("Escape in the report closes it, never the copilot's panel it was opened from", async () => {
  // The dock's panel (chat-dock.tsx) closes on Escape typed inside it. The
  // dialog claims its Escape; a portal that would let it bubble through
  // React's tree to the panel is still not the panel's.
  let panelClosed = 0;
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (closesChatPanel(event)) panelClosed += 1;
  };
  const elsewhere = document.createElement("div");
  document.body.append(elsewhere);
  renderTree(
    <aside onKeyDown={onKeyDown}>
      <AiReportButton target={{ surface: "assistant_chat", content: ANSWER }} />
      {createPortal(<input aria-label="portaled field" />, elsewhere)}
    </aside>,
  );
  await openDialog();
  const popup = document.querySelector<HTMLElement>('[role="dialog"]');
  assert.ok(popup);
  pressKey(reasonRadio(words.reasons.offensive), "Escape");
  await tick(500);
  assert.equal(document.querySelector('[role="dialog"]'), null, "the report closed");
  assert.equal(panelClosed, 0, "the panel stays open");

  const portaled = elsewhere.querySelector("input");
  assert.ok(portaled);
  pressKey(portaled, "Escape");
  assert.equal(panelClosed, 0, "a key from a portal is not the panel's");

  // In the panel itself, Escape still closes it.
  pressKey(trigger(), "Escape");
  assert.equal(panelClosed, 1);
});
