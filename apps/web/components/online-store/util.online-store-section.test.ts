import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getOnlineStoreSectionFromFieldName,
  getOnlineStoreSectionFromPathname,
  listOnlineStoreSectionsOfFields,
  resolveOnlineStoreErrorSection,
} from "./util.online-store-section";

test("reads the section segment of an editor URL", () => {
  assert.equal(getOnlineStoreSectionFromPathname("/online-store/home"), "home");
  assert.equal(getOnlineStoreSectionFromPathname("/online-store/seo/"), "seo");
  assert.equal(getOnlineStoreSectionFromPathname("/online-store/contact?x=1"), "contact");
});

test("answers null outside the editor and for unknown sections", () => {
  assert.equal(getOnlineStoreSectionFromPathname("/online-store"), null);
  assert.equal(getOnlineStoreSectionFromPathname("/online-store/"), null);
  assert.equal(getOnlineStoreSectionFromPathname("/online-store/whatever"), null);
  assert.equal(getOnlineStoreSectionFromPathname("/dashboard/settings"), null);
  assert.equal(getOnlineStoreSectionFromPathname("/online-storefront/home"), null);
});

test("maps a field to the section that draws it", () => {
  assert.equal(getOnlineStoreSectionFromFieldName("identity.name"), "identity");
  assert.equal(getOnlineStoreSectionFromFieldName("identity.primaryColor"), "identity");
  assert.equal(getOnlineStoreSectionFromFieldName("home.announcementHref"), "home");
  assert.equal(getOnlineStoreSectionFromFieldName("home.heroImages[2]"), "home");
  assert.equal(
    getOnlineStoreSectionFromFieldName("contact.channels.formRecipientEmail"),
    "contact",
  );
  assert.equal(getOnlineStoreSectionFromFieldName("contact.social.instagram"), "contact");
  assert.equal(getOnlineStoreSectionFromFieldName("legal.footerNote"), "legal");
  assert.equal(getOnlineStoreSectionFromFieldName("seo.googleSiteVerification"), "seo");
});

test("maps the store's website to the identity section, where it is edited", () => {
  assert.equal(getOnlineStoreSectionFromFieldName("contact.social.website"), "identity");
});

test("answers null for a field outside the five sections", () => {
  assert.equal(getOnlineStoreSectionFromFieldName("unknown.field"), null);
  assert.equal(getOnlineStoreSectionFromFieldName(""), null);
});

test("lists the sections of invalid fields once each, in rail order", () => {
  assert.deepEqual(
    listOnlineStoreSectionsOfFields([
      "seo.googleSiteVerification",
      "contact.social.website",
      "contact.email",
      "contact.social.x",
      "identity.name",
    ]),
    ["identity", "contact", "seo"],
  );
  assert.deepEqual(listOnlineStoreSectionsOfFields([]), []);
});

test("stays on the current section when it has an error itself", () => {
  assert.equal(
    resolveOnlineStoreErrorSection({ errorSections: ["identity", "contact"], current: "contact" }),
    "contact",
  );
});

test("opens the first section with an error in rail order otherwise", () => {
  assert.equal(
    resolveOnlineStoreErrorSection({ errorSections: ["identity", "seo"], current: "home" }),
    "identity",
  );
  assert.equal(
    resolveOnlineStoreErrorSection({ errorSections: ["legal"], current: "identity" }),
    "legal",
  );
});

test("resolves no section when none has an error", () => {
  assert.equal(resolveOnlineStoreErrorSection({ errorSections: [], current: "home" }), null);
});
