import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { act } from "react";
import { NextIntlClientProvider } from "next-intl";

import { GLASS_FRAME, GLASS_FRAME_ON_DARK } from "@/components/shared/glass";
import { enableMockTimers, mount } from "@/lib/testing/dom";
import messages from "@/messages/fr.json";

// The proof beside the sign-in form: the rating, three loueurs' words in glass cards and the
// plan's perks. The cards slide in a window whose sides fade by a mask of its own, never by
// anything written while they move, and none of them blurs the sky behind it, so a slide redraws
// nothing but the track. Every card is as tall as the tallest, and a dot shows its card at once
// under reduced motion.

const { auth } = messages;

/** What the carousel was asked: the cards it was sent to, and the events it was listened to on. */
let scrolls: { index: number; jump: boolean | undefined }[] = [];
let listened: string[] = [];
const api = {
  on: (event: string) => {
    listened.push(event);
    return api;
  },
  off: () => api,
  scrollTo: (index: number, jump?: boolean) => {
    scrolls.push({ index, jump });
  },
  scrollNext: () => {},
  selectedScrollSnap: () => 0,
  canScrollPrev: () => true,
  canScrollNext: () => true,
};

// The shared UI package imports Embla from its own dependencies.
const fromUi = createRequire(
  new URL("../../../../../../packages/ui/src/components/carousel.tsx", import.meta.url),
);
mock.module(pathToFileURL(fromUi.resolve("embla-carousel-react")).href, {
  defaultExport: () => [() => {}, api],
});

let LoginSocialProof: typeof import("./login-social-proof").LoginSocialProof;
before(async () => {
  ({ LoginSocialProof } = await import("./login-social-proof"));
});

let reducedMotion = false;
let unmount: (() => void) | null = null;
beforeEach(() => {
  enableMockTimers();
  scrolls = [];
  listened = [];
  reducedMotion = false;
  mock.method(window, "matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)" && reducedMotion,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  mock.restoreAll();
  mock.timers.reset();
});

const render = () => {
  const view = mount(
    <NextIntlClientProvider locale="fr" timeZone="Europe/Paris" messages={messages}>
      <LoginSocialProof />
    </NextIntlClientProvider>,
  );
  unmount = view.unmount;
  return view.container;
};

const classesOf = (element: Element | null) => {
  assert.ok(element);
  return (element.getAttribute("class") ?? "").split(/\s+/);
};

const dot = (container: HTMLElement, name: string) => {
  const found = container.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
  assert.ok(found, `the dot of ${name}`);
  return found;
};

const click = (button: HTMLButtonElement) =>
  act(() => {
    button.dispatchEvent(new window.MouseEvent("click", { bubbles: true }) as unknown as Event);
  });

test("the rating, the three reviews with their dots, and the perks", () => {
  const container = render();
  const text = container.textContent ?? "";
  for (const words of [auth.socialProofRating, auth.socialProofTrusted]) {
    assert.ok(text.includes(words), words);
  }
  assert.equal(container.querySelectorAll("figure blockquote").length, 3);
  for (const id of ["review1", "review2", "review3"] as const) {
    assert.ok(text.includes(auth[`${id}Quote`]), id);
    assert.ok(text.includes(auth[`${id}Role`]), id);
  }
  for (const name of ["Timothée", "Martin", "Romain"]) dot(container, name);
  for (const perk of ["perk1", "perk2", "perk3"] as const) {
    assert.ok(text.includes(auth[perk]), perk);
  }
});

test("the reviews' rim blurs nothing behind it; the glass on a dark sky still does", () => {
  assert.doesNotMatch(GLASS_FRAME, /backdrop-(blur|saturate)/);
  assert.ok(GLASS_FRAME_ON_DARK.split(" ").includes("backdrop-blur-xl"));
});

test("the window's sides fade by a mask of its own, never by one on each card", () => {
  const container = render();
  const carousel = container.querySelector('[data-slot="carousel"]');
  assert.ok(
    classesOf(carousel).some((name) =>
      name.startsWith("*:data-[slot=carousel-content]:[mask-image:linear-gradient(to_right,"),
    ),
    "the viewport's mask",
  );
  assert.equal(container.querySelector("[data-edge-fade]"), null);
  for (const element of container.querySelectorAll('[data-slot="carousel-item"] *')) {
    assert.ok(!classesOf(element).some((name) => name.includes("mask-")), "no mask on a card");
  }
});

test("every card stretches to its slide's height, its words at the top and its loueur below", () => {
  const container = render();
  const slides = container.querySelectorAll('[data-slot="carousel-item"]');
  assert.equal(slides.length, 3);
  for (const slide of slides) {
    assert.ok(classesOf(slide).includes("items-stretch"));
    assert.ok(!classesOf(slide).includes("items-center"));
    const card = slide.querySelector("figure");
    assert.ok(classesOf(card?.parentElement ?? null).includes("flex-col"), "the rim");
    for (const name of ["flex-1", "flex-col", "justify-between"]) {
      assert.ok(classesOf(card).includes(name), name);
    }
  }
});

test("a dot slides to its card, and shows it at once under reduced motion", () => {
  const container = render();
  click(dot(container, "Martin"));
  reducedMotion = true;
  click(dot(container, "Romain"));
  assert.deepEqual(scrolls, [
    { index: 1, jump: false },
    { index: 2, jump: true },
  ]);
});

test("nothing listens to the carousel's scroll", () => {
  render();
  assert.ok(listened.includes("select"));
  assert.ok(!listened.includes("scroll"));
});
