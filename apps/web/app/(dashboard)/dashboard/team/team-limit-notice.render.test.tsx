import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { NativeAppProvider } from "@/components/native/native-app-provider";
import { BROWSER_CONTEXT, type NativeAppContext } from "@/lib/native/app-context";
import { mount } from "@/lib/testing/dom";

import { TeamLimitNotice } from "./team-limit-notice";

// The team's limit names the plan that lifts it in a browser, with its
// button; inside the Louez app, only the limit.

const IN_APP: NativeAppContext = {
  isNativeApp: true,
  platform: "android",
  appVersion: "1.0.0",
  protocolVersion: 1,
};

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const render = (context: NativeAppContext) => {
  const view = mount(
    <NativeAppProvider value={context}>
      <TeamLimitNotice
        title="Limit reached"
        description="Upgrade to add more."
        inAppDescription="You are using 2 out of 2 team members on your current plan."
        actionLabel="Add more"
        plan="ultra"
      />
    </NativeAppProvider>,
  );
  unmount = view.unmount;
  return view.container;
};

test("a browser names the upgrade and links to it", () => {
  const container = render(BROWSER_CONTEXT);
  assert.match(container.textContent ?? "", /Upgrade to add more\./);
  assert.ok(container.querySelector("a"), "the plan's link is there");
});

test("the app states the limit, with no upgrade text or link", () => {
  const container = render(IN_APP);
  const text = container.textContent ?? "";
  assert.match(text, /2 out of 2 team members/);
  assert.doesNotMatch(text, /Upgrade|Add more/);
  assert.equal(container.querySelector("a"), null);
});
