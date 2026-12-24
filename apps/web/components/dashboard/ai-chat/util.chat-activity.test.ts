import assert from "node:assert/strict";
import test from "node:test";

import { getStoreDay } from "@/lib/dashboard/util.store-day";

import { activityDay, conversationTitleOf, isDefaultChatTitle } from "./util.chat-activity";

test("the server's English placeholders are default titles", () => {
  assert.equal(isDefaultChatTitle("Untitled"), true);
  assert.equal(isDefaultChatTitle("New conversation"), true);
  assert.equal(isDefaultChatTitle("  "), true);
  assert.equal(isDefaultChatTitle(null), true);
  assert.equal(isDefaultChatTitle("Y a-t-il des retours ?"), false);
});

test("the title is the first question, cut at 100 characters, as the server stores it", () => {
  const long = "a".repeat(140);
  assert.equal(
    conversationTitleOf([
      { role: "user", parts: [{ type: "text", text: long }] },
      { role: "assistant", parts: [{ type: "text", text: "Réponse" }] },
    ]),
    "a".repeat(100),
  );
  assert.equal(conversationTitleOf([]), null);
  assert.equal(
    conversationTitleOf([{ role: "assistant", parts: [{ type: "text", text: "Bonjour" }] }]),
    null,
  );
});

test("activity falls on a day of the store's: today, yesterday, the week before, older", () => {
  // 16:12 in Los Angeles, already the 20th in Paris.
  const today = getStoreDay(new Date("2026-11-20T00:12:00Z"), "America/Los_Angeles");
  assert.equal(activityDay(new Date("2026-11-19T08:00:00Z"), today), "today");
  assert.equal(activityDay(new Date("2026-11-19T07:59:00Z"), today), "yesterday");
  assert.equal(activityDay(new Date("2026-11-18T08:00:00Z"), today), "yesterday");
  assert.equal(activityDay(new Date("2026-11-18T07:59:00Z"), today), "week");
  assert.equal(activityDay(new Date("2026-11-12T08:00:00Z"), today), "week");
  assert.equal(activityDay(new Date("2026-11-12T07:59:00Z"), today), "older");
});
