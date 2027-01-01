import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { act } from "react";
import { NextIntlClientProvider } from "next-intl";

import { GLASS_FRAME, GLASS_FRAME_ON_DARK } from "@/components/shared/glass";
import { enableMockTimers, mount, tick } from "@/lib/testing/dom";
import messages from "@/messages/fr.json";

// The proof beside the sign-in form: the rating, three loueurs' words in glass cards and the
// plan's perks. The cards slide in a window whose sides fade by a mask of its own, never by
// anything written while they move, and none of them blurs the sky behind it, so a slide redraws
// nothing but the track. Every card is as tall as the tallest. Under reduced motion every card
// shows at once, by a dot, an arrow key or no rotation at all; otherwise a dot, even the current
// one, restarts the rotation's 8 seconds.

const { auth } = messages;

/**
 * What the carousel was asked: its options, the cards it was sent to, how often it moved on by
 * itself, and the events it was listened to on.
 */
let options: { duration?: number } | undefined;
let scrolls: { index: number; jump: boolean | undefined }[] = [];
let advances = 0;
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
  scrollNext: () => {
    advances += 1;
  },
  selectedScrollSnap: () => 0,
  canScrollPrev: () => true,
  canScrollNext: () => true,
};

// The shared UI package imports Embla from its own dependencies.
const fromUi = createRequire(
  new URL("../../../../../../packages/ui/src/components/carousel.tsx", import.meta.url),
);
mock.module(pathToFileURL(fromUi.resolve("embla-carousel-react")).href, {
  defaultExport: (given: typeof options) => {
    options = given;
    return [() => {}, api];
  },
});

let LoginSocialProof: typeof import("./login-social-proof").LoginSocialProof;
before(async () => {
  ({ LoginSocialProof } = await import("./login-social-proof"));
});

const ROTATION_MS = 8000;

/** The visitor's motion setting, and what listens to it changing. */
let reducedMotion = false;
const motionListeners = new Set<() => void>();
const setReducedMotion = (reduce: boolean) =>
  act(() => {
    reducedMotion = reduce;
    for (const listener of motionListeners) listener();
  });

let unmount: (() => void) | null = null;
beforeEach(() => {
  enableMockTimers();
  options = undefined;
  scrolls = [];
  advances = 0;
  listened = [];
  reducedMotion = false;
  motionListeners.clear();
  mock.method(window, "matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)" && reducedMotion,
    media: query,
    addEventListener: (_: "change", listener: () => void) => motionListeners.add(listener),
    removeEventListener: (_: "change", listener: () => void) => motionListeners.delete(listener),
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

// Embla places the track by the slides' offsets, and a track that becomes their offsetParent
// (will-change: transform) loses the window's negative side margin: every card would rest 40 px
// to the left, in the fade. Embla's own transform on the track already promotes it.
test("the track is left for Embla to place, its slides measured from the window", () => {
  const container = render();
  const track = container.querySelector('[data-slot="carousel-content"] > div');
  assert.ok(!classesOf(track).some((name) => name.startsWith("will-change")));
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
  setReducedMotion(true);
  click(dot(container, "Romain"));
  assert.deepEqual(scrolls, [
    { index: 1, jump: false },
    { index: 2, jump: true },
  ]);
});

test("the slide takes Embla's 18, and none under reduced motion, the arrow keys' too", () => {
  render();
  assert.equal(options?.duration, 18);
  setReducedMotion(true);
  assert.equal(options?.duration, 0);
  setReducedMotion(false);
  assert.equal(options?.duration, 18);
});

test("under reduced motion from the first paint, no slide and no rotation", async () => {
  reducedMotion = true;
  const container = render();
  assert.equal(options?.duration, 0);
  click(dot(container, "Martin"));
  assert.deepEqual(scrolls, [{ index: 1, jump: true }]);
  await tick(ROTATION_MS * 2);
  assert.equal(advances, 0);
});

test("the rotation moves on every 8 seconds", async () => {
  render();
  await tick(ROTATION_MS - 1);
  assert.equal(advances, 0);
  await tick(1);
  assert.equal(advances, 1);
});

test("activating the current dot restarts the rotation's 8 seconds", async () => {
  const container = render();
  await tick(ROTATION_MS - 2000);
  click(dot(container, "Timothée"));
  assert.deepEqual(scrolls, [{ index: 0, jump: false }]);
  await tick(ROTATION_MS - 1);
  assert.equal(advances, 0);
  await tick(1);
  assert.equal(advances, 1);
});

test("nothing listens to the carousel's scroll", () => {
  render();
  assert.ok(listened.includes("select"));
  assert.ok(!listened.includes("scroll"));
});
