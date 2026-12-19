import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import React, { isValidElement, type ReactNode } from "react";

// tsx loads the shared UI package through CommonJS with the classic JSX runtime.
Object.assign(globalThis, { React });

// Inside the Louez app, the billing card's handoff shows one neutral line and no
// form that would lead to Stripe; a browser keeps the form.

let inNativeApp = false;
let kind = "billing_card_setup";

mock.module("next-intl/server", {
  namedExports: {
    getTranslations: async (namespace: string) => (key: string) => `${namespace}.${key}`,
  },
});
mock.module("@/lib/auth", { namedExports: { auth: async () => ({ user: { id: "u1" } }) } });
mock.module("@/lib/native/app-context.server", {
  namedExports: { isNativeAppRequest: async () => inNativeApp },
});
mock.module("@louez/api/services/handoffs", {
  namedExports: {
    handoffPath: (token: string) => `/handoffs/${token}`,
    handoffDonePath: (id: string) => `/handoffs/done/${id}`,
    invitationPayloadOf: () => null,
    invitationShown: () => null,
    readHandoffLink: async () => ({
      ok: true,
      row: { id: "h1", kind, revision: 1 },
      store: { name: "Vélo Brest" },
    }),
  },
});
mock.module("@louez/api/services/approval-page", {
  namedExports: { readApprovalPage: async () => ({ ok: false, reason: "invalid" }) },
});

type Props = { children?: ReactNode } & Record<string, unknown>;

const elementsIn = (node: ReactNode): React.ReactElement<Props>[] => {
  if (Array.isArray(node)) return node.flatMap(elementsIn);
  if (!isValidElement<Props>(node)) return [];
  return [node, ...elementsIn(node.props.children)];
};

let HandoffPage: typeof import("./page").default;
before(async () => {
  ({ default: HandoffPage } = await import("./page"));
});

const pageFor = async (nativeApp: boolean) => {
  inNativeApp = nativeApp;
  const page = await HandoffPage({
    params: Promise.resolve({ token: "abc" }),
    searchParams: Promise.resolve({}),
  });
  const elements = elementsIn(page);
  return { title: elements[0]?.props.title, form: elements.some(({ type }) => type === "form") };
};

test("in the app, the billing card shows the neutral line and no form", async () => {
  assert.deepEqual(await pageFor(true), { title: "nativeApp.planManagedOutside", form: false });
});

test("in a browser, the billing card keeps its form", async () => {
  assert.deepEqual(await pageFor(false), {
    title: "handoff.kinds.billing_card_setup.title",
    form: true,
  });
});

test("in the app, a step that is no purchase keeps its form", async () => {
  kind = "stripe_connect_onboarding";
  try {
    assert.equal((await pageFor(true)).form, true);
  } finally {
    kind = "billing_card_setup";
  }
});
