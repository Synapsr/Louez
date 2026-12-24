import type { UIMessage } from "@ai-sdk/react";

import { parseAdvisorAddToCartInput } from "@/lib/ai/advisor/util.add-to-cart";

import type { AdvisorRecommendedProduct } from "./advisor-product-cards";

type AdvisorMessagePart = UIMessage["parts"][number];

/** A product the advisor's `add_to_cart` tool put in the cart (client-side output). */
export interface AdvisorCartAddition {
  productId: string;
  productName: string;
  startDate: string;
  endDate: string;
}

/**
 * What the thread renders for one message part. Only data already in the
 * message is read: no part ever triggers a request.
 */
export type AdvisorPartView =
  | { kind: "text"; key: string; text: string }
  | { kind: "products"; key: string; products: AdvisorRecommendedProduct[] }
  | { kind: "cartAddition"; key: string; addition: AdvisorCartAddition };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Products carried by a `recommend_products` tool result, or none. */
export const getRecommendedProducts = (output: unknown): AdvisorRecommendedProduct[] => {
  if (!isRecord(output) || !Array.isArray(output.products)) {
    return [];
  }
  return output.products;
};

/** The line an `add_to_cart` call added, or null when it failed or is still running. */
export const getCartAddition = (
  input: unknown,
  output: unknown,
  timezone: string | undefined,
): AdvisorCartAddition | null => {
  if (!isRecord(output) || output.success !== true || typeof output.productName !== "string") {
    return null;
  }
  const parsed = parseAdvisorAddToCartInput(input, timezone);
  if (!parsed.ok) {
    return null;
  }
  return {
    productId: parsed.request.productId,
    productName: output.productName,
    startDate: parsed.request.startDate,
    endDate: parsed.request.endDate,
  };
};

const toPartView = (
  part: AdvisorMessagePart,
  key: string,
  timezone: string | undefined,
): AdvisorPartView | null => {
  if (part.type === "text") {
    return part.text.trim() ? { kind: "text", key, text: part.text } : null;
  }
  if (part.type === "tool-recommend_products" && part.state === "output-available") {
    const products = getRecommendedProducts(part.output);
    return products.length > 0 ? { kind: "products", key, products } : null;
  }
  if (part.type === "tool-add_to_cart" && part.state === "output-available") {
    const addition = getCartAddition(part.input, part.output, timezone);
    return addition ? { kind: "cartAddition", key, addition } : null;
  }
  return null;
};

/**
 * The visible parts of a message, in reading order. The model usually calls
 * its tools before writing, so cards that come before any text are moved
 * after the first text: the sentence introduces the cards, never the reverse.
 */
export const getAdvisorPartViews = (
  message: UIMessage,
  timezone: string | undefined,
): AdvisorPartView[] => {
  const views = message.parts
    .map((part, index) => toPartView(part, `${message.id}-${index}`, timezone))
    .filter((view): view is AdvisorPartView => view !== null);

  const firstTextIndex = views.findIndex((view) => view.kind === "text");
  if (firstTextIndex <= 0) {
    return views;
  }
  const firstText = views[firstTextIndex];
  return firstText
    ? [firstText, ...views.slice(0, firstTextIndex), ...views.slice(firstTextIndex + 1)]
    : views;
};

/**
 * True while the advisor works on a reply and has not written a sentence of
 * it yet, tool calls included: the typing indicator stays up until then.
 */
export const isAdvisorReplyPending = (messages: UIMessage[], isLoading: boolean): boolean => {
  if (!isLoading) {
    return false;
  }
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant") {
    return true;
  }
  return !last.parts.some((part) => part.type === "text" && part.text.trim());
};
