import assert from "node:assert/strict";
import { test } from "node:test";

import { selectAuthMessages } from "./auth-messages";

// The login HTML carries its messages: only the auth pages' own, and without Louez
// Cloud's perks or reeent's cohort offer when the instance does not bill (design §7.3:
// no price on the login).

const messages = {
  auth: {
    login: "Connexion",
    perk1: "bookings",
    perk2: "contracts",
    perk3: "store",
    passkey: { add: "Add" },
    reeentJoin: { title: "Join", offer: { title: "commission" } },
  },
  common: { save: "Enregistrer" },
  dashboard: { settings: { subscription: { price: "price" } } },
};

test("only the auth pages' namespaces reach the browser", () => {
  assert.deepEqual(Object.keys(selectAuthMessages(messages, true)).sort(), ["auth", "common"]);
  assert.deepEqual(selectAuthMessages(messages, true).auth, messages.auth);
});

test("without platform billing the perks and the cohort offer are left out, nothing else", () => {
  assert.deepEqual(selectAuthMessages(messages, false), {
    auth: { login: "Connexion", passkey: { add: "Add" }, reeentJoin: { title: "Join" } },
    common: { save: "Enregistrer" },
  });
  assert.deepEqual(messages.auth.reeentJoin.offer, { title: "commission" });
});

test("no locale's sign-in messages promise an offer, perks included", async () => {
  // A store created from the sign-up page may be one the billing service bills, which
  // gets no free reservations and no Louez price (design §6.4: generic copy only).
  // One stated exception: reeent's launch cohort offer (`auth.reeentJoin.offer`), the
  // commission waiver every store in the cohort gets. The reeent sign-in shows it from a
  // live count of the seats left, and only where billing is on.
  const { readdir, readFile } = await import("node:fs/promises");
  const directory = new URL("../../messages/", import.meta.url);
  for (const file of (await readdir(directory)).filter((name) => name.endsWith(".json"))) {
    const catalogue: unknown = JSON.parse(await readFile(new URL(file, directory), "utf8"));
    assert.ok(catalogue && typeof catalogue === "object" && !Array.isArray(catalogue), file);
    const messages = Object.fromEntries(Object.entries(catalogue));
    for (const billingEnabled of [false, true]) {
      const selected = selectAuthMessages(messages, billingEnabled);
      const text = JSON.stringify(selected);
      assert.doesNotMatch(text, /€|£|¥|\$\s?\d|\d\s?\$|\d\s?%|%\s?\d/, file);
      const reeentJoin = typeof selected.auth === "object" ? selected.auth.reeentJoin : undefined;
      const offer = typeof reeentJoin === "object" ? reeentJoin.offer : undefined;
      assert.equal(offer !== undefined, billingEnabled, `${file} reeentJoin.offer`);
    }
    // The invitation names no reward, the perks no free reservations.
    const auth: unknown = messages.auth;
    assert.ok(auth && typeof auth === "object", file);
    const texts = Object.fromEntries(Object.entries(auth));
    for (const key of ["referralBanner", "referralBannerGeneric", "perk1", "perk2", "perk3"]) {
      assert.equal(typeof texts[key], "string", `${file} ${key}`);
      assert.doesNotMatch(String(texts[key]), /\{count|\d+\s*\S*\s*(réservations|reservations)/i, `${file} ${key}`);
    }
  }
});
