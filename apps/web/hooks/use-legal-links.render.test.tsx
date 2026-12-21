import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { act } from "react";

import { NextIntlClientProvider } from "next-intl";

import { InstanceProvider, type InstanceConfig } from "@/components/instance-provider";
import { NativeAppContextValue } from "@/components/native/native-app-provider";
import { BROWSER_CONTEXT, type NativeAppContext } from "@/lib/native/app-context";
import { mount } from "@/lib/testing/dom";
import messages from "@/messages/fr.json";

// The legal links of the account menus, clicked on the web and in the app:
// the app opens each one in its in-app browser, the instance's own page
// included, never over the Menu tab's WebView.

const openExternal = mock.fn(async (_url: string) => {});
mock.module("@/lib/native/capabilities", { namedExports: { openExternal } });

const IN_THE_APP: NativeAppContext = {
  isNativeApp: true,
  platform: "ios",
  appVersion: "1.0.0",
  protocolVersion: 1,
};

const INSTANCE: InstanceConfig = {
  standalone: false,
  emailConfigured: true,
  googleAuthConfigured: true,
  billingEnabled: true,
};

let unmount = () => {};
afterEach(() => {
  unmount();
  openExternal.mock.resetCalls();
});

const renderLinks = async (native: NativeAppContext, instance: Partial<InstanceConfig> = {}) => {
  const { useLegalLinks } = await import("./use-legal-links");
  const Links = () => {
    const { links, onOpen } = useLegalLinks();
    return links.map((link) => (
      <a key={link.id} href={link.href} target="_blank" onClick={onOpen}>
        {link.id}
      </a>
    ));
  };
  const view = mount(
    <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
      <InstanceProvider config={{ ...INSTANCE, ...instance }}>
        <NativeAppContextValue.Provider value={native}>
          <Links />
        </NativeAppContextValue.Provider>
      </InstanceProvider>
    </NextIntlClientProvider>,
  );
  unmount = view.unmount;
  return Array.from(view.container.querySelectorAll("a"));
};

/** A click the page may still act on: true when nothing prevented its default. */
const click = (anchor: HTMLAnchorElement) => {
  const event = new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  act(() => {
    anchor.dispatchEvent(event as unknown as Event);
  });
  return !event.defaultPrevented;
};

test("in the app, a standalone instance's own privacy page opens in the in-app browser", async () => {
  const [privacy] = await renderLinks(IN_THE_APP, { standalone: true, billingEnabled: false });

  assert.equal(privacy.getAttribute("href"), "/privacy");
  assert.equal(click(privacy), false, "the WebView does not load it");
  assert.deepEqual(
    openExternal.mock.calls.map((call) => call.arguments[0]),
    [new URL("/privacy", window.location.href).href],
  );
});

test("in the app, Louez Cloud's links open in the in-app browser", async () => {
  const links = await renderLinks(IN_THE_APP);

  for (const link of links) assert.equal(click(link), false, link.textContent ?? "");
  assert.deepEqual(
    openExternal.mock.calls.map((call) => call.arguments[0]),
    [
      "https://louez.io/fr/legal/politique-confidentialite",
      new URL("/terms", window.location.href).href,
    ],
  );
});

test("on the web, the links open as links do, in a new tab", async () => {
  const links = await renderLinks(BROWSER_CONTEXT);

  assert.deepEqual(
    links.map((link) => link.textContent),
    ["privacy", "terms"],
  );
  for (const link of links) assert.equal(click(link), true);
  assert.equal(openExternal.mock.callCount(), 0);
});
