import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { NextIntlClientProvider } from "next-intl";

import { InstanceProvider } from "@/components/instance-provider";
import { NativeAppProvider } from "@/components/native/native-app-provider";
import { BROWSER_CONTEXT, type NativeAppContext } from "@/lib/native/app-context";
import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import { OnboardingLogo } from "./onboarding-logo";

const IOS_APP: NativeAppContext = {
  isNativeApp: true,
  platform: "ios",
  appVersion: "1.0.0",
  protocolVersion: 1,
};

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const renderLogo = ({
  billingEnabled = true,
  nativeApp = BROWSER_CONTEXT,
}: { billingEnabled?: boolean; nativeApp?: NativeAppContext } = {}) => {
  const view = mount(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="Europe/Paris">
      <InstanceProvider
        config={{
          standalone: false,
          emailConfigured: true,
          googleAuthConfigured: true,
          billingEnabled,
        }}
      >
        <NativeAppProvider value={nativeApp}>
          <OnboardingLogo />
        </NativeAppProvider>
      </InstanceProvider>
    </NextIntlClientProvider>,
  );
  unmount = view.unmount;
  return view.container;
};

test("the logo opens louez.io in the reader's language, in a new tab", () => {
  const link = renderLogo().querySelector("a");
  assert.equal(link?.getAttribute("href"), "https://louez.io/en");
  assert.equal(link?.getAttribute("target"), "_blank");
  assert.equal(link?.getAttribute("aria-label"), "Louez.io (opens in a new tab)");
});

test("the logo leads nowhere on a self-hosted instance", () => {
  const container = renderLogo({ billingEnabled: false });
  assert.equal(container.querySelector("a"), null);
  assert.ok(container.querySelector('[aria-label="Louez"]'));
});

test("the logo leads nowhere in the mobile app", () => {
  assert.equal(renderLogo({ nativeApp: IOS_APP }).querySelector("a"), null);
});
