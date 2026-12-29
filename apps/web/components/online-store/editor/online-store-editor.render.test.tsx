import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, useSyncExternalStore } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { toastManager } from "@louez/ui";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { ONLINE_STORE_SECTIONS } from "../online-store.constants";
import { getOnlineStoreSectionFromPathname } from "../util.online-store-section";
import type { OnlineStoreEditorStore } from "../util.online-store-form";

// A save the editor's schema refuses is never silent: a short toast says
// so, the rail marks the sections holding an error, and the section to fix
// opens with its first invalid field focused, from whichever section the
// merchant saved. The router is replaced by one that only moves the URL;
// the sketch and the image uploads, which these checks never reach, are
// left out.

let pathname = "/online-store/home";
const pathnameListeners = new Set<() => void>();
const pushes: string[] = [];
const navigate = (href: string) => {
  pathname = href;
  for (const listener of pathnameListeners) listener();
};
const subscribePathname = (listener: () => void) => {
  pathnameListeners.add(listener);
  return () => pathnameListeners.delete(listener);
};
const usePathname = () => useSyncExternalStore(subscribePathname, () => pathname);
const router = {
  push: (href: string) => {
    pushes.push(href);
    navigate(href);
  },
  replace: navigate,
  refresh: () => {},
  back: () => {},
  prefetch: () => {},
};

mock.module("next/navigation", {
  namedExports: {
    usePathname,
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(),
  },
});

// Uploads go through the storage SDK, which no check here reaches.
mock.module("@/hooks/use-image-upload", {
  namedExports: {
    ImageUploadValidationError: class extends Error {},
    useImageUpload: () => ({
      uploadImage: async () => "",
      deleteImage: async () => {},
      isUploading: false,
    }),
  },
});

mock.module("./online-store-canvas", {
  namedExports: { OnlineStoreCanvas: () => null },
});

// Loaded once their modules are replaced.
const loadEditor = async () => ({
  ...(await import("./online-store-editor")),
  ...(await import("./online-store-section-panel")),
});

const store: OnlineStoreEditorStore = {
  id: "s1",
  canManageSettings: true,
  name: "Ar Mor Location",
  slug: "ar-mor-location",
  tagline: null,
  description: null,
  email: null,
  phone: null,
  address: null,
  latitude: null,
  longitude: null,
  logoUrl: null,
  darkLogoUrl: null,
  faviconUrl: null,
  cgv: null,
  legalNotice: null,
  includeCgvInContract: false,
  allowSearchIndexing: true,
  settings: null,
  theme: { mode: "light", primaryColor: "#2563eb" },
};

const words = messages.dashboard.onlineStore;

const toasts: Array<{ title?: unknown; type?: unknown }> = [];
const addToast = toastManager.add;

let view: ReturnType<typeof mount> | null = null;
beforeEach(() => {
  pathname = "/online-store/home";
  pushes.length = 0;
  toasts.length = 0;
  toastManager.add = ((toast: { title?: unknown; type?: unknown }) => {
    toasts.push(toast);
    return "toast";
  }) as typeof toastManager.add;
});
afterEach(() => {
  view?.unmount();
  view = null;
  toastManager.add = addToast;
});

const renderEditor = async (editorStore: OnlineStoreEditorStore = store) => {
  const { OnlineStoreEditor, OnlineStoreSectionPanel } = await loadEditor();
  const RoutedPanel = () => {
    const section = getOnlineStoreSectionFromPathname(usePathname());
    return section ? <OnlineStoreSectionPanel section={section} /> : null;
  };
  const queryClient = new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } });

  view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <QueryClientProvider client={queryClient}>
          <KeyboardShortcutsProvider initialShortcuts={{}}>
            <StoreProvider
              role="owner"
              storeId="s1"
              currency="EUR"
              storeSlug={editorStore.slug}
              storeName={editorStore.name}
            >
              <OnlineStoreEditor store={editorStore}>
                <RoutedPanel />
              </OnlineStoreEditor>
            </StoreProvider>
          </KeyboardShortcutsProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  await settle();

  return view.container;
};

const query = <T extends Element = HTMLElement>(root: ParentNode, selector: string) => {
  const element = root.querySelector<T & Element>(selector);
  assert.ok(element, `${selector} is on screen`);
  return element as T;
};

/** Presence as a boolean: a failed check never prints a whole element. */
const isOnScreen = (root: ParentNode, selector: string) => root.querySelector(selector) !== null;

const railLink = (root: ParentNode, section: string) =>
  query<HTMLAnchorElement>(root, `nav a[href="/online-store/${section}"]`);

const hasErrorMarker = (link: HTMLElement) =>
  link.querySelector('[data-slot="online-store-rail-error"]') !== null &&
  (link.textContent ?? "").includes(words.sectionHasErrors);

/** A click on Save, which takes the focus from the field being typed in. */
const save = async (root: ParentNode) => {
  const button = query<HTMLButtonElement>(root, 'button[type="submit"]');
  await act(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    button.click();
  });
  await settle();
};

/** The switch of a settings row, named by the row's label. */
const rowSwitch = (root: ParentNode, id: string) =>
  query(root, `[role="switch"][aria-labelledby="${id}-label"]`);

const setSwitch = async (element: HTMLElement, on: boolean) => {
  if ((element.getAttribute("aria-checked") === "true") !== on) {
    await act(async () => element.click());
  }
  await settle();
};

test("a save refused from home opens identity at its invalid field", async () => {
  const root = await renderEditor();

  // Identity: a name too short to save.
  await act(async () => navigate("/online-store/identity"));
  typeInto(query<HTMLInputElement>(root, 'input[name="identity.name"]'), "A");
  await settle();

  // Back on home, where every field is valid, the merchant saves.
  await act(async () => navigate("/online-store/home"));
  await settle();
  assert.equal(isOnScreen(root, '[aria-invalid="true"]'), false);
  await save(root);

  assert.deepEqual(toasts, [{ title: words.invalidSave, type: "error" }]);
  assert.deepEqual(pushes, ["/online-store/identity"]);
  assert.equal(hasErrorMarker(railLink(root, "identity")), true);
  assert.equal(hasErrorMarker(railLink(root, "home")), false);

  const name = query<HTMLInputElement>(root, 'input[name="identity.name"]');
  assert.equal(name.getAttribute("aria-invalid"), "true");
  assert.ok(document.activeElement === name, "the field has the focus");
  const error = document.getElementById(name.getAttribute("aria-describedby") ?? "");
  assert.equal(error?.textContent, "Minimum 2 characters");

  // Fixed, the error and the rail's marker go.
  typeInto(name, "Ar Mor");
  await settle();
  assert.equal(name.getAttribute("aria-invalid"), null);
  assert.equal(hasErrorMarker(railLink(root, "identity")), false);
});

test("the store's website, kept with the contact details, is fixed in identity", async () => {
  const root = await renderEditor();

  await act(async () => navigate("/online-store/identity"));
  typeInto(query<HTMLInputElement>(root, 'input[name="contact.social.website"]'), "armor");
  await act(async () => navigate("/online-store/contact"));
  await settle();
  await save(root);

  assert.deepEqual(pushes, ["/online-store/identity"]);
  assert.equal(hasErrorMarker(railLink(root, "identity")), true);
  assert.equal(hasErrorMarker(railLink(root, "contact")), false);
  const website = query<HTMLInputElement>(root, 'input[name="contact.social.website"]');
  assert.ok(document.activeElement === website, "the field has the focus");
  assert.equal((root.textContent ?? "").includes("Invalid URL"), true);
});

test("an invalid hex colour blocks the save, says why, and clears once valid", async () => {
  pathname = "/online-store/identity";
  const root = await renderEditor();
  const hex = query<HTMLInputElement>(root, "#primary-color-hex");

  typeInto(hex, "12ZZ");
  await settle();
  // Quiet before the first save.
  assert.equal(hex.getAttribute("aria-invalid"), null);

  await save(root);

  assert.deepEqual(toasts, [{ title: words.invalidSave, type: "error" }]);
  // Already on the section: no navigation, the colour is focused.
  assert.deepEqual(pushes, []);
  assert.equal(hex.getAttribute("aria-invalid"), "true");
  assert.ok(document.activeElement === hex, "the field has the focus");
  assert.equal(
    query(root, `#${hex.getAttribute("aria-describedby")}`).textContent,
    messages.validation.color,
  );
  assert.equal(hasErrorMarker(railLink(root, "identity")), true);

  typeInto(hex, "0D9488");
  await settle();
  assert.equal(hex.getAttribute("aria-invalid"), null);
  assert.equal(isOnScreen(root, "#primary-color-hex-error"), false);
  assert.equal(hasErrorMarker(railLink(root, "identity")), false);
});

test("a link kept behind the announcement switch shows while it is invalid", async () => {
  const root = await renderEditor();
  const announcementSwitch = query<HTMLElement>(
    root,
    `[aria-label="${messages.dashboard.onlineStore.home.announcement.title}"]`,
  );

  await act(async () => announcementSwitch.click());
  await settle();
  typeInto(query<HTMLInputElement>(root, 'input[name="home.announcementHref"]'), "example.com");
  await act(async () => announcementSwitch.click());
  await settle();
  assert.equal(isOnScreen(root, 'input[name="home.announcementHref"]'), false);

  await save(root);

  const href = query<HTMLInputElement>(root, 'input[name="home.announcementHref"]');
  assert.equal(href.getAttribute("aria-invalid"), "true");
  assert.ok(document.activeElement === href, "the field has the focus");
  assert.equal(hasErrorMarker(railLink(root, "home")), true);
});

test("a colour typed with a stray character is never saved as the one before", async () => {
  pathname = "/online-store/identity";
  const root = await renderEditor();
  const hex = query<HTMLInputElement>(root, "#primary-color-hex");
  const saveButton = query<HTMLButtonElement>(root, 'button[type="submit"]');
  assert.equal(saveButton.disabled, true);

  // The saved colour, then a character that is not a hex digit.
  typeInto(hex, "2563EBZ");
  await settle();
  assert.equal(hex.value, "2563EBZ");
  assert.equal(saveButton.disabled, false);

  await save(root);

  assert.deepEqual(toasts, [{ title: words.invalidSave, type: "error" }]);
  assert.equal(hex.getAttribute("aria-invalid"), "true");
  assert.ok(document.activeElement === hex, "the field has the focus");
  assert.equal(
    document.getElementById("primary-color-hex-error")?.textContent,
    messages.validation.color,
  );
});

test("a field in a folded group opens its group and takes the focus", async () => {
  pathname = "/online-store/identity";
  const root = await renderEditor();
  typeInto(query<HTMLInputElement>(root, 'input[name="identity.name"]'), "A");
  await settle();

  const trigger = query<HTMLButtonElement>(root, '[data-slot="collapsible-trigger"]');
  assert.equal(trigger.textContent, words.identity.presentation.title);
  await act(async () => trigger.click());
  await settle();
  const name = query<HTMLInputElement>(root, 'input[name="identity.name"]');
  assert.equal(name.closest<HTMLElement>('[data-slot="collapsible-panel"]')?.hidden, true);

  await save(root);

  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  assert.equal(name.closest<HTMLElement>('[data-slot="collapsible-panel"]')?.hidden, false);
  assert.equal(name.getAttribute("aria-invalid"), "true");
  assert.ok(document.activeElement === name, "the field has the focus");
});

test("a link behind the switch stays on screen while it is corrected, until a reset", async () => {
  const root = await renderEditor();
  const announcementSwitch = query<HTMLElement>(
    root,
    `[aria-label="${words.home.announcement.title}"]`,
  );
  await act(async () => announcementSwitch.click());
  await settle();
  typeInto(query<HTMLInputElement>(root, 'input[name="home.announcementHref"]'), "example.com");
  await act(async () => announcementSwitch.click());
  await settle();
  await save(root);

  // Corrected keystroke by keystroke: valid halfway, still there to finish.
  for (const text of ["https://example.co", "https://example.com"]) {
    typeInto(query<HTMLInputElement>(root, 'input[name="home.announcementHref"]'), text);
    await settle();
    const href = query<HTMLInputElement>(root, 'input[name="home.announcementHref"]');
    assert.equal(href.value, text);
    assert.equal(href.getAttribute("aria-invalid"), null);
  }
  assert.equal(hasErrorMarker(railLink(root, "home")), false);

  const cancel = [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === messages.common.cancel,
  );
  assert.ok(cancel);
  await act(async () => cancel.click());
  await settle();
  assert.equal(isOnScreen(root, 'input[name="home.announcementHref"]'), false);
});

test("contact values behind their switches stay on screen while they are corrected", async () => {
  pathname = "/online-store/contact";
  const root = await renderEditor();
  const whatsappSwitch = rowSwitch(root, "contact.channels.whatsapp");
  const formSwitch = query<HTMLElement>(
    root,
    `[aria-label="${messages.dashboard.settings.contactSettings.form.label}"]`,
  );

  await setSwitch(whatsappSwitch, true);
  await setSwitch(formSwitch, true);
  typeInto(
    query<HTMLInputElement>(root, 'input[name="contact.channels.whatsappNumber"]'),
    `+${"0".repeat(50)}`,
  );
  typeInto(
    query<HTMLInputElement>(root, 'input[name="contact.channels.formRecipientEmail"]'),
    "nobody",
  );
  await setSwitch(whatsappSwitch, false);
  await setSwitch(formSwitch, false);
  assert.equal(isOnScreen(root, 'input[name="contact.channels.whatsappNumber"]'), false);
  assert.equal(isOnScreen(root, 'input[name="contact.channels.formRecipientEmail"]'), false);

  await save(root);

  const number = query<HTMLInputElement>(root, 'input[name="contact.channels.whatsappNumber"]');
  assert.equal(number.getAttribute("aria-invalid"), "true");
  assert.ok(document.activeElement === number, "the field has the focus");
  assert.equal(
    query<HTMLInputElement>(root, 'input[name="contact.channels.formRecipientEmail"]').getAttribute(
      "aria-invalid",
    ),
    "true",
  );

  // Spaces around the number do not count, as for the API.
  typeInto(number, `  ${"0".repeat(10)}  `);
  for (const text of ["a@b.co", "a@b.com"]) {
    typeInto(
      query<HTMLInputElement>(root, 'input[name="contact.channels.formRecipientEmail"]'),
      text,
    );
    await settle();
    const recipient = query<HTMLInputElement>(
      root,
      'input[name="contact.channels.formRecipientEmail"]',
    );
    assert.equal(recipient.value, text);
    assert.equal(recipient.getAttribute("aria-invalid"), null);
  }
  assert.equal(
    query<HTMLInputElement>(root, 'input[name="contact.channels.whatsappNumber"]').getAttribute(
      "aria-invalid",
    ),
    null,
  );
  assert.equal(hasErrorMarker(railLink(root, "contact")), false);
});

test("too many photos and an impossible discount each say why", async () => {
  const root = await renderEditor({
    ...store,
    theme: {
      mode: "light",
      primaryColor: "#2563eb",
      heroImages: Array.from({ length: 6 }, (_, index) => `https://s3.test/s1/hero-${index}.jpg`),
      maxDiscountPercent: 150,
    },
  });
  // Something to save.
  await setSwitch(rowSwitch(root, "home.showMap"), false);

  await save(root);

  const photos = query(root, '[role="group"][aria-labelledby="hero-images-upload-label"]');
  assert.equal(photos.getAttribute("aria-invalid"), "true");
  assert.equal(
    document.getElementById(photos.getAttribute("aria-describedby") ?? "")?.textContent,
    "Maximum 5 items",
  );
  // The first control of the photos takes the focus.
  assert.ok(photos.contains(document.activeElement));

  const slider = query(root, '[aria-labelledby="max-discount-label"][aria-invalid="true"]');
  assert.equal(
    document.getElementById(slider.getAttribute("aria-describedby") ?? "")?.textContent,
    "Maximum value is 100",
  );
  assert.equal(hasErrorMarker(railLink(root, "home")), true);
});

test("a save refused from the phone preview closes it to show the field", async () => {
  pathname = "/online-store/identity";
  const root = await renderEditor();
  typeInto(query<HTMLInputElement>(root, 'input[name="identity.name"]'), "A");
  const previewButton = [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === words.preview,
  );
  assert.ok(previewButton);
  await act(async () => previewButton.click());
  await settle();
  assert.equal(isOnScreen(document, '[role="dialog"]'), true);

  await save(root);

  assert.equal(isOnScreen(document, '[role="dialog"]'), false);
  assert.ok(
    document.activeElement === query(root, 'input[name="identity.name"]'),
    "the field has the focus",
  );
});

test("a refused save scrolls the panel alone, so the top bar stays in place", async () => {
  pathname = "/online-store/identity";
  const root = await renderEditor();
  const name = query<HTMLInputElement>(root, 'input[name="identity.name"]');
  typeInto(name, "A");
  await settle();

  // The panel shows 600px under a 64px top bar; the field sits further down.
  const box = (top: number, height: number) => () => new window.DOMRect(0, top, 0, height);
  const panel = query(root, '[data-slot="online-store-panel"]');
  panel.getBoundingClientRect = box(64, 600);
  name.getBoundingClientRect = box(1000, 36);
  const scrolledIntoView: Element[] = [];
  const scrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolledIntoView.push(this);
  };

  try {
    await save(root);
  } finally {
    Element.prototype.scrollIntoView = scrollIntoView;
  }

  assert.ok(document.activeElement === name, "the field has the focus");
  assert.equal(scrolledIntoView.length, 0, "no scroll reaches past the panel");
  // Centred in the panel: 1000 - 64 - (600 - 36) / 2.
  assert.equal(panel.scrollTop, 654);
  assert.equal(document.documentElement.scrollTop, 0);
});

/**
 * Whether an element is taken out of the flow, at any screen size, by a
 * class or its own style. Classes for its ::before and ::after are its own.
 */
const isOutOfFlow = (element: HTMLElement) =>
  element.className
    .split(/\s+/)
    .some(
      (token) =>
        !/(^|:)(before|after):/.test(token) &&
        ["sr-only", "absolute", "fixed"].includes(token.split(":").at(-1) ?? ""),
    ) || ["absolute", "fixed"].includes(element.style.position);

const isPositioned = (element: HTMLElement) =>
  /(^|\s)(relative|absolute|fixed|sticky)(\s|$)/.test(element.className) ||
  ["relative", "absolute", "fixed", "sticky"].includes(element.style.position);

test("nothing taken out of the flow escapes its panel to stretch the page", async () => {
  const root = await renderEditor();
  const editor = query(root, '[data-slot="online-store-editor"]');
  const panel = query(root, '[data-slot="online-store-panel"]');

  for (const section of ONLINE_STORE_SECTIONS) {
    await act(async () => navigate(`/online-store/${section}`));
    await settle();

    const loose: string[] = [];
    for (const element of editor.querySelectorAll<HTMLElement>("*")) {
      if (!isOutOfFlow(element)) continue;
      let box = element.parentElement;
      while (box && box !== editor && !isPositioned(box)) box = box.parentElement;
      // Held by a box of the editor, and by one that scrolls with the panel when in it.
      const held =
        box !== null && box !== editor && (!panel.contains(element) || panel.contains(box));
      if (!held) loose.push(`${element.tagName.toLowerCase()}.${element.className}`);
    }
    assert.deepEqual(loose, [], `${section}: every hidden element has a positioned box`);
  }
});
