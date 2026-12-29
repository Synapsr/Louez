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

const renderEditor = async () => {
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
              storeSlug={store.slug}
              storeName={store.name}
            >
              <OnlineStoreEditor store={store}>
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

const railLink = (root: ParentNode, section: string) =>
  query<HTMLAnchorElement>(root, `nav a[href="/online-store/${section}"]`);

const hasErrorMarker = (link: HTMLElement) =>
  link.querySelector('[data-slot="online-store-rail-error"]') !== null &&
  (link.textContent ?? "").includes(words.sectionHasErrors);

const save = async (root: ParentNode) => {
  const button = query<HTMLButtonElement>(root, 'button[type="submit"]');
  await act(async () => {
    button.click();
  });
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
  assert.equal(root.querySelector('[aria-invalid="true"]'), null);
  await save(root);

  assert.deepEqual(toasts, [{ title: words.invalidSave, type: "error" }]);
  assert.deepEqual(pushes, ["/online-store/identity"]);
  assert.equal(hasErrorMarker(railLink(root, "identity")), true);
  assert.equal(hasErrorMarker(railLink(root, "home")), false);

  const name = query<HTMLInputElement>(root, 'input[name="identity.name"]');
  assert.equal(name.getAttribute("aria-invalid"), "true");
  assert.equal(document.activeElement, name);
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
  assert.equal(document.activeElement, website);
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
  assert.equal(document.activeElement, hex);
  assert.equal(
    query(root, `#${hex.getAttribute("aria-describedby")}`).textContent,
    messages.validation.color,
  );
  assert.equal(hasErrorMarker(railLink(root, "identity")), true);

  typeInto(hex, "0D9488");
  await settle();
  assert.equal(hex.getAttribute("aria-invalid"), null);
  assert.equal(root.querySelector("#primary-color-hex-error"), null);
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
  assert.equal(root.querySelector('input[name="home.announcementHref"]'), null);

  await save(root);

  const href = query<HTMLInputElement>(root, 'input[name="home.announcementHref"]');
  assert.equal(href.getAttribute("aria-invalid"), "true");
  assert.equal(document.activeElement, href);
  assert.equal(hasErrorMarker(railLink(root, "home")), true);
});
