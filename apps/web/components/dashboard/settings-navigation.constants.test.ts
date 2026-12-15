import assert from "node:assert/strict";
import { test } from "node:test";

import messages from "@/messages/fr.json";

import {
  SETTINGS_NAVIGATION_ITEMS,
  filterSettingsNavigationItems,
  opensOnlineStoreEditor,
} from "./settings-navigation.constants";
import {
  getMessageText,
  getSearchableMessageText,
  getSettingsSearchScore,
} from "./util.settings-search";

// The plan, referral and per-store admin pricing pages only exist with platform billing
// (louez-billing docs/plans/design.md §7.2): the settings menu and its search hide them.

const ids = (options: Parameters<typeof filterSettingsNavigationItems>[0]) =>
  filterSettingsNavigationItems(options).map((item) => item.id);

test("billing pages are listed only when the instance bills its stores", () => {
  const off = ids({
    billingEnabled: false,
    legacyBillingEnabled: false,
    billingPagesEnabled: false,
    electronicInvoicingEnabled: true,
    isPlatformAdmin: true,
  });
  for (const id of ["subscription", "referrals", "admin"]) assert.ok(!off.includes(id), id);
  assert.ok(off.includes("payments"), "online payments are not platform billing");

  const on = ids({
    billingEnabled: true,
    legacyBillingEnabled: true,
    billingPagesEnabled: false,
    electronicInvoicingEnabled: true,
    isPlatformAdmin: true,
  });
  for (const id of ["subscription", "referrals", "admin"]) assert.ok(on.includes(id), id);
  assert.deepEqual(
    on.filter((id) => !off.includes(id)).sort(),
    ["admin", "referrals", "subscription"],
    "nothing else changes",
  );
});

test("referrals are listed only for a store Louez's own billing bills", () => {
  // Their rewards are credits on Louez's own billing: a store the billing service bills
  // never gets one (maybeGrantReferrerReward), so its menu does not offer them.
  const legacy = ids({
    billingEnabled: true,
    legacyBillingEnabled: true,
    billingPagesEnabled: false,
    electronicInvoicingEnabled: true,
    isPlatformAdmin: false,
  });
  const service = ids({
    billingEnabled: true,
    legacyBillingEnabled: false,
    billingPagesEnabled: true,
    electronicInvoicingEnabled: true,
    isPlatformAdmin: false,
  });
  assert.ok(legacy.includes("referrals"));
  assert.ok(!service.includes("referrals"));
  assert.deepEqual(
    legacy.filter((id) => !service.includes(id)),
    ["referrals"],
    "nothing else changes",
  );
});

test("the platform-admin and invoicing rules still apply", () => {
  const member = ids({
    billingEnabled: true,
    legacyBillingEnabled: true,
    billingPagesEnabled: false,
    electronicInvoicingEnabled: false,
    isPlatformAdmin: false,
  });
  assert.ok(!member.includes("admin"));
  assert.ok(member.includes("subscription"));
});

test("Facturation is listed only for a viewer who may open the billing pages", () => {
  // lib/billing/billing-access.ts decides it: service mode, then the owner of a store
  // the service bills or a platform admin (M2 plan D4).
  for (const isPlatformAdmin of [false, true]) {
    const hidden = ids({
      billingEnabled: true,
      legacyBillingEnabled: false,
      billingPagesEnabled: false,
      electronicInvoicingEnabled: true,
      isPlatformAdmin,
    });
    assert.ok(!hidden.includes("billing"));
    const shown = ids({
      billingEnabled: true,
      legacyBillingEnabled: false,
      billingPagesEnabled: true,
      electronicInvoicingEnabled: true,
      isPlatformAdmin,
    });
    assert.deepEqual(
      shown.filter((id) => !hidden.includes(id)),
      ["billing"],
      "nothing else changes",
    );
  }
});

test("Facturation leaves the menu while Louez's own billing still bills the store", () => {
  // Its card lives in the subscription then: the page would have nothing to show.
  const legacy = ids({
    billingEnabled: true,
    legacyBillingEnabled: true,
    billingPagesEnabled: true,
    electronicInvoicingEnabled: true,
    isPlatformAdmin: false,
  });
  assert.ok(!legacy.includes("billing"));
});

const item = (id: string) => {
  const found = SETTINGS_NAVIGATION_ITEMS.find((candidate) => candidate.id === id);
  assert.ok(found, id);
  return found;
};

const score = (id: string, query: string) => {
  const { searchPaths, descriptionPath, labelPath } = item(id);
  return getSettingsSearchScore({
    content: getSearchableMessageText(messages, searchPaths),
    description: getMessageText(messages, descriptionPath),
    label: getMessageText(messages, labelPath),
    query,
  });
};

test("the account and the team are found by the search, not listed in the menu", () => {
  for (const id of ["account", "team"]) {
    assert.equal(item(id).navigation, false, id);
    assert.equal(item(id).group, "accountData", id);
    assert.ok(getMessageText(messages, item(id).labelPath), `${id} has a label`);
  }
  assert.equal(score("team", "équipe"), 0, "the team page by its own title");
  assert.notEqual(score("account", "mot de passe"), null);
  assert.notEqual(score("team", "inviter"), null);
});

test("a query found as a phrase ranks above the same words scattered", () => {
  // The promo codes hold "mot de passe" only inside "promotionnels" and "dépasser".
  const account = score("account", "mot de passe");
  const promoCodes = score("promo-codes", "mot de passe");
  assert.ok(account !== null && promoCodes !== null);
  assert.ok(account < promoCodes);
});

test("only the entries of the online store editor are marked as another space", () => {
  const marked = SETTINGS_NAVIGATION_ITEMS.filter((entry) => opensOnlineStoreEditor(entry.href));
  assert.deepEqual(marked.map((entry) => entry.id).sort(), [
    "appearance",
    "contact",
    "legal",
    "online-store",
    "seo",
  ]);
  assert.equal(opensOnlineStoreEditor("/online-storefront"), false);
});
