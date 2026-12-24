import assert from "node:assert/strict";
import { test } from "node:test";

import type { UIMessage } from "@ai-sdk/react";

import {
  getAdvisorPartViews,
  getCartAddition,
  isAdvisorReplyPending,
} from "./util.advisor-message-parts";

const TIMEZONE = "Europe/Paris";

const product = {
  id: "p1",
  name: "Escarpins en satin noir",
  price: "35.00",
  pricingMode: "day" as const,
  image: null,
};

const cartInput = {
  productId: "p1",
  quantity: 1,
  startDate: "2027-03-12T09:00:00+01:00",
  endDate: "2027-03-15T18:00:00+01:00",
};

const message = (role: UIMessage["role"], parts: UIMessage["parts"]): UIMessage => ({
  id: "m1",
  role,
  parts,
});

const text = (value: string): UIMessage["parts"][number] => ({ type: "text", text: value });

const recommendation: UIMessage["parts"][number] = {
  type: "tool-recommend_products",
  toolCallId: "c1",
  state: "output-available",
  input: { productIds: ["p1"], reason: "" },
  output: { reason: "", products: [product] },
};

const cartAdded: UIMessage["parts"][number] = {
  type: "tool-add_to_cart",
  toolCallId: "c2",
  state: "output-available",
  input: cartInput,
  output: { success: true, productName: "Escarpins en satin noir" },
};

test("moves cards that precede any text after the first text", () => {
  const views = getAdvisorPartViews(
    message("assistant", [{ type: "step-start" }, recommendation, text("Voici deux modèles.")]),
    TIMEZONE,
  );

  assert.deepEqual(
    views.map((view) => view.kind),
    ["text", "products"],
  );
});

test("keeps the order when the text already comes first", () => {
  const views = getAdvisorPartViews(
    message("assistant", [text("Voici deux modèles."), recommendation, text("Lequel ?")]),
    TIMEZONE,
  );

  assert.deepEqual(
    views.map((view) => view.kind),
    ["text", "products", "text"],
  );
});

test("shows the cards alone while the text has not arrived", () => {
  const views = getAdvisorPartViews(message("assistant", [recommendation, text("")]), TIMEZONE);

  assert.deepEqual(
    views.map((view) => view.kind),
    ["products"],
  );
});

test("reads a successful add_to_cart output with its period", () => {
  const addition = getCartAddition(
    cartInput,
    { success: true, productName: "Escarpins" },
    TIMEZONE,
  );

  assert.deepEqual(addition, {
    productId: "p1",
    productName: "Escarpins",
    startDate: "2027-03-12T08:00:00.000Z",
    endDate: "2027-03-15T17:00:00.000Z",
  });
});

test("ignores a failed or malformed add_to_cart", () => {
  assert.equal(getCartAddition(cartInput, { success: false, reason: "unavailable" }, TIMEZONE), null);
  assert.equal(getCartAddition({ productId: "p1" }, { success: true, productName: "X" }, TIMEZONE), null);
  assert.equal(getCartAddition(cartInput, null, TIMEZONE), null);
});

test("renders the cart line after the sentence that announces it", () => {
  const views = getAdvisorPartViews(
    message("assistant", [cartAdded, { type: "step-start" }, text("C'est fait !")]),
    TIMEZONE,
  );

  assert.deepEqual(
    views.map((view) => view.kind),
    ["text", "cartAddition"],
  );
});

test("the reply is pending until its first sentence, tool calls included", () => {
  const user = message("user", [text("Je fais du 39.")]);
  const toolOnly = message("assistant", [
    {
      type: "tool-check_availability",
      toolCallId: "c3",
      state: "input-available",
      input: {},
    },
  ]);
  const answered = message("assistant", [text("Voici.")]);

  assert.equal(isAdvisorReplyPending([user], true), true);
  assert.equal(isAdvisorReplyPending([user, toolOnly], true), true);
  assert.equal(isAdvisorReplyPending([user, answered], true), false);
  assert.equal(isAdvisorReplyPending([user], false), false);
  assert.equal(isAdvisorReplyPending([], true), true);
});
