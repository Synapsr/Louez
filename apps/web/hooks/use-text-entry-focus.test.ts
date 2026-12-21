import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { test } from "node:test";

import { isTextEntry } from "./use-text-entry-focus";

const element = (html: string) => {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host.firstElementChild;
};

test("a text field, an e-mail, a phone number or a text area raise the keyboard", () => {
  for (const html of [
    "<input>",
    '<input type="email">',
    '<input type="tel">',
    "<textarea></textarea>",
    '<div contenteditable="true"></div>',
  ]) {
    assert.equal(isTextEntry(element(html)), true, html);
  }
});

test("a tick, a radio, a button or nothing do not", () => {
  for (const html of [
    '<input type="checkbox">',
    '<input type="radio">',
    '<input type="submit">',
    "<button>Save</button>",
    "<div></div>",
  ]) {
    assert.equal(isTextEntry(element(html)), false, html);
  }
  assert.equal(isTextEntry(null), false);
});
