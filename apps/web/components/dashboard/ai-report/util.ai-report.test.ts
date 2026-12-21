import assert from "node:assert/strict";
import { test } from "node:test";

import type { UIMessage } from "@ai-sdk/react";

import { reportInputOf, reportableAnswerOf } from "./util.ai-report";

// What a report quotes of an answer, and what it sends.

const parts = (...texts: string[]): UIMessage["parts"] => [
  { type: "step-start" },
  ...texts.map((text) => ({ type: "text" as const, text })),
];

test("an answer is reported once written: never while it streams, never without text", () => {
  const answer = parts("Ada has 4 reservations.", "Her next one starts Monday.");
  assert.equal(reportableAnswerOf(answer, { streaming: true }), null);
  assert.equal(
    reportableAnswerOf(answer, { streaming: false }),
    "Ada has 4 reservations.\nHer next one starts Monday.",
  );
  assert.equal(reportableAnswerOf(parts("  ", "\n"), { streaming: false }), null);
  assert.equal(reportableAnswerOf([{ type: "step-start" }], { streaming: false }), null);
});

test("a blank comment and absent ids are left out, a long answer is cut", () => {
  assert.deepEqual(
    reportInputOf(
      { surface: "assistant_chat", content: "  An answer.  ", conversationId: null },
      { reason: "other", comment: "   " },
    ),
    { surface: "assistant_chat", reason: "other", content: "An answer." },
  );
  const { content } = reportInputOf(
    { surface: "advisor_conversation", content: "a".repeat(4500), conversationId: "conv_1" },
    { reason: "inaccurate", comment: "" },
  );
  assert.equal(content.length, 4000);
  assert.ok(content.endsWith("…"));
});
