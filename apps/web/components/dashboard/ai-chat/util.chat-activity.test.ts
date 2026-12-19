import assert from "node:assert/strict";
import test from "node:test";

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

test("activity falls on today, yesterday or earlier", () => {
  const now = new Date(2026, 10, 19, 16, 12);
  assert.equal(activityDay(new Date(2026, 10, 19, 0, 0), now), "today");
  assert.equal(activityDay(new Date(2026, 10, 18, 23, 59), now), "yesterday");
  assert.equal(activityDay(new Date(2026, 10, 18, 0, 0), now), "yesterday");
  assert.equal(activityDay(new Date(2026, 10, 17, 23, 59), now), "earlier");
});
