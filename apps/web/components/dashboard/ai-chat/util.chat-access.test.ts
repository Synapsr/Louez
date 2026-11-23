import assert from "node:assert/strict";
import test from "node:test";

import { chatAccessOf } from "./util.chat-access";

test("without billing every store chats, with no plan to sell", () => {
  assert.deepEqual(chatAccessOf({ planSlug: "pay_as_you_go", billingEnabled: false }), {
    available: true,
    canUpgrade: false,
  });
});

test("pay as you go has no chat, and a plan above", () => {
  assert.deepEqual(chatAccessOf({ planSlug: "pay_as_you_go", billingEnabled: true }), {
    available: false,
    canUpgrade: true,
  });
});

test("Pro chats and may still upgrade; Ultra is the top", () => {
  assert.deepEqual(chatAccessOf({ planSlug: "pro", billingEnabled: true }), {
    available: true,
    canUpgrade: true,
  });
  assert.deepEqual(chatAccessOf({ planSlug: "ultra", billingEnabled: true }), {
    available: true,
    canUpgrade: false,
  });
});
