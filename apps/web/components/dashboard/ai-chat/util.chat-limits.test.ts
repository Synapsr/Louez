import assert from "node:assert/strict";
import { test } from "node:test";

import messages from "@/messages/en.json";

import { chatErrorMessageKey, chatLimitKindOf } from "./util.chat-limits";

// A limit the chat hits names the upgrade that lifts it in a browser; inside
// the Louez app it only states the limit, with no word of buying anything.

const textOf = (key: string): string => {
  let node: unknown = messages.dashboard.aiChat;
  for (const part of key.split(".")) {
    node = (node as Record<string, unknown>)[part];
  }
  assert.equal(typeof node, "string", key);
  return node as string;
};

const LIMIT_CODES = ["upgrade_required", "rate_limit:minute", "rate_limit:hour", "rate_limit:day"];

test("the API's codes map to their limit, anything else is a failure", () => {
  assert.deepEqual(LIMIT_CODES.map(chatLimitKindOf), ["upgrade", "minute", "hour", "day"]);
  assert.equal(chatLimitKindOf("rate_limit:week"), null);
  assert.equal(chatLimitKindOf(""), null);
  assert.equal(chatErrorMessageKey("boom", { purchasesAllowed: false }), "error");
});

test("a browser keeps the upgrade wording", () => {
  assert.match(
    textOf(chatErrorMessageKey("rate_limit:day", { purchasesAllowed: true })),
    /Upgrade/,
  );
  assert.equal(
    chatErrorMessageKey("upgrade_required", { purchasesAllowed: true }),
    "limits.upgradeRequired",
  );
});

test("the app states each limit without upgrade, plan or unlock wording", () => {
  for (const code of LIMIT_CODES) {
    const text = textOf(chatErrorMessageKey(code, { purchasesAllowed: false }));
    assert.doesNotMatch(text, /upgrade|unlock|Pro|Ultra|buy|subscri/i, text);
  }
});
