import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, type ReactNode, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import type { SigningSummary } from "@/lib/signing/signing-summary";
import { mount, settle } from "@/lib/testing/dom";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

// A signing link's page outside the dashboard, as Next renders it: the
// layout once, the page again for each address. The page gives its screens
// their words, in the language of its address and only those; the customer
// reads the document there and picks another language from it.

const messagesOf = (locale: string) => (locale === "en" ? en : de);
mock.module("next-intl/server", {
  namedExports: {
    // The request's language, as the first address set it.
    getLocale: async () => "de",
    getMessages: async ({ locale }: { locale?: string } = {}) => messagesOf(locale ?? "de"),
    getTranslations: async () => (key: string) => key,
  },
});

const replaced: string[] = [];
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({
      replace: (href: string) => {
        replaced.push(href);
      },
      refresh: () => {},
    }),
    redirect: (href: string) => {
      throw new Error(`redirected to ${href}`);
    },
  },
});

const TOKEN = "Lk7hJ2mQ9xR4tV1nB8cZ0Abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH";
const PATH = `/sign/${TOKEN}`;
const LINK_HASH = "a".repeat(64);
let documentHash = LINK_HASH;

mock.module("@louez/api/services/signing-links", {
  namedExports: {
    openSigningLink: async () => ({
      id: TOKEN.slice(0, 21),
      status: "active",
      locale: "de",
      documentType: "contract",
      reservationId: "res_1",
      inspectionId: null,
      contentHash: LINK_HASH,
    }),
    signingPath: (token: string) => `/sign/${token}`,
    signingTarget: () => ({ type: "contract", reservationId: "res_1" }),
  },
});
mock.module("@louez/db", { namedExports: { db: {} } });
mock.module("@/lib/signing/document-snapshot", {
  namedExports: {
    readDocumentSnapshot: async () => ({ type: "contract", content: {} }),
    snapshotFingerprint: () => documentHash,
  },
});
let amounts: Pick<Extract<SigningSummary, { kind: "contract" }>, "charges" | "taxRate" | "total">;
mock.module("@/lib/signing/signing-summary", {
  namedExports: {
    signingSummaryOf: () => ({
      kind: "contract",
      store: { name: "Kayak Rhône", logoUrl: null },
      reservationNumber: "R-1042",
      customerName: "Lena Vogel",
      timezone: "Europe/Paris",
      startDate: new Date("2026-07-04T08:00:00Z"),
      endDate: new Date("2026-07-05T17:00:00Z"),
      currency: "EUR",
      items: [{ id: "item_1", name: "Kayak biplace", quantity: 1, totalPrice: 90 }],
      deposit: 300,
      ...amounts,
    }),
  },
});

let unmount: (() => void) | null = null;
beforeEach(() => {
  amounts = { charges: [], taxRate: null, total: 90 };
});
afterEach(() => {
  unmount?.();
  unmount = null;
  documentHash = LINK_HASH;
});

const pageAt = async (lang: string) => {
  const { default: SigningPage } = await import("./page");
  return SigningPage({
    params: Promise.resolve({ token: TOKEN }),
    searchParams: Promise.resolve({ lang }),
  });
};

/** Mounts the layout once around the page at `lang`; `navigate` renders the page at another. */
const renderPage = async (lang: string) => {
  const { default: SigningLayout } = await import("../layout");
  let show: (page: ReactNode) => void = () => {};
  const first = await pageAt(lang);
  // The router's slot: the page segment, swapped without rendering the layout again.
  const Slot = () => {
    const [page, setPage] = useState<ReactNode>(first);
    show = setPage;
    return page;
  };
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const mounted = mount(
    <QueryClientProvider client={queryClient}>
      {SigningLayout({ children: <Slot /> })}
    </QueryClientProvider>,
  );
  unmount = mounted.unmount;
  await settle();
  return {
    navigate: async (next: string) => {
      const page = await pageAt(next);
      act(() => show(page));
      await settle();
    },
  };
};

const text = () => document.body.textContent ?? "";
const submitButton = () =>
  [...document.querySelectorAll("button")].find((button) =>
    [de.signing.submit, en.signing.submit].includes(button.textContent?.trim() ?? ""),
  );
/** The summary's lines, each its term and its value, as the page shows them. */
const summaryLines = () =>
  [...document.querySelectorAll('[data-slot="description-item"]')].map((item) =>
    ["dt", "dd"].map((tag) => item.querySelector(tag)?.textContent?.replace(/\s/g, " ")),
  );
const documentLink = () => document.querySelector<HTMLAnchorElement>('a[href*="/document"]');

test("an active link's page speaks the customer's language, with the signing words only", async () => {
  await renderPage("de");
  assert.ok(text().includes(de.signing.documents.contract), "the document's name, in German");
  assert.ok(text().includes(de.signing.reservation.replace("{number}", "R-1042")));
  assert.equal(submitButton()?.textContent?.trim(), de.signing.submit);
  assert.ok(!text().includes(en.signing.submit), "nothing falls back to another language");
});

test("the document and its signature read as one column, not as two cards", async () => {
  await renderPage("de");
  assert.equal(document.querySelector('[data-slot="card"]'), null);
  const separators = document.querySelectorAll('[data-slot="separator"]');
  assert.equal(separators.length, 1);
  const follows = (from: Element, to: Element | null | undefined) =>
    to && Boolean(from.compareDocumentPosition(to) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(!follows(separators[0], documentLink()), "the document above");
  assert.ok(follows(separators[0], submitButton()), "its signature below");
});

test("the help sits beside the document's name, the reservation's number beneath", async () => {
  await renderPage("de");
  const title = document.querySelector("h1");
  assert.equal(title?.textContent, de.signing.documents.contract);
  const help = title?.nextElementSibling;
  assert.equal(help?.getAttribute("aria-label"), de.signing.helpLabel);
  assert.equal(
    title?.parentElement?.nextElementSibling?.textContent,
    de.signing.reservation.replace("{number}", "R-1042"),
  );
});

test("the summary lists each charge between the lines and the total, the deposit after it", async () => {
  amounts = {
    charges: [
      { kind: "discount", amount: -10 },
      { kind: "deliveryFee", amount: 12 },
      { kind: "tax", amount: 5.06 },
    ],
    taxRate: 5.5,
    total: 97.06,
  };
  await renderPage("de");
  assert.deepEqual(summaryLines().slice(1), [
    ["Kayak biplace", "90,00 €"],
    [de.signing.discount, "-10,00 €"],
    [de.signing.deliveryFee, "12,00 €"],
    [de.signing.tax.replace("{rate}", "5,5"), "5,06 €"],
    [de.signing.total, "97,06 €"],
    [de.signing.deposit, "300,00 €"],
  ]);
});

test("a contract of its lines alone shows no charge", async () => {
  await renderPage("de");
  assert.deepEqual(summaryLines().slice(1), [
    ["Kayak biplace", "90,00 €"],
    [de.signing.total, "90,00 €"],
    [de.signing.deposit, "300,00 €"],
  ]);
});

test("the customer picks another language: the form and the PDF follow it", async () => {
  replaced.length = 0;
  const page = await renderPage("de");
  const trigger = document.querySelector<HTMLButtonElement>(
    `button[aria-label="${de.signing.language}"]`,
  );
  assert.ok(trigger, "the page offers its languages");
  act(() => trigger.focus());
  // Enter on a focused button is its click, as a browser sends it.
  act(() => {
    trigger.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event,
    );
    trigger.click();
  });
  await settle();
  const english = [...document.querySelectorAll('[role="menuitemradio"]')].find((item) =>
    item.textContent?.includes("English"),
  );
  assert.ok(english, "English is one of them");
  await act(async () => {
    (english as HTMLElement).click();
  });
  await settle();
  assert.deepEqual(replaced, [`${PATH}?lang=en`]);

  // Next renders the page at its new address; the layout stays as it was.
  await page.navigate("en");
  assert.equal(submitButton()?.textContent?.trim(), en.signing.submit, "the sign button");
  assert.ok(text().includes(en.signing.accept.contract), "what the customer accepts");
  assert.equal(documentLink()?.getAttribute("href"), `${PATH}/document?lang=en`, "the PDF");
});

test("a link whose document changed since says so at once: the customer asks for a new one", async () => {
  documentHash = "b".repeat(64);
  await renderPage("de");
  assert.ok(text().includes(de.signing.stale.title));
  assert.ok(text().includes(de.signing.stale.description));
  assert.equal(submitButton(), undefined, "nothing to sign");
  assert.equal(documentLink(), null, "nor to read");
});
