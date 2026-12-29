import assert from "node:assert/strict";
import { test } from "node:test";

import { createTranslator } from "next-intl";

import { updateOnlineStoreInputSchema } from "@louez/validations";

import enMessages from "@/messages/en.json";
import frMessages from "@/messages/fr.json";

import {
  type OnlineStoreEditorStore,
  type OnlineStoreFormValues,
  buildOnlineStoreDefaults,
  buildOnlineStorePayload,
  createOnlineStoreFormSchema,
  getSketchValues,
  hasFieldErrors,
  isHexColor,
  isSameValue,
  listInvalidFieldNames,
  listDirtySections,
  listReplacedImages,
  listUnsavedImages,
  parseHexInput,
} from "./util.online-store-form";

const store: OnlineStoreEditorStore = {
  id: "s1",
  canManageSettings: true,
  name: "Ar Mor Location",
  slug: "ar-mor-location",
  tagline: "Vélos et paddles à Carnac",
  description: "<p>Depuis 2012.</p>",
  email: "contact@armor.example",
  phone: "02 97 00 00 00",
  address: "1 quai des Pêcheurs, Carnac",
  latitude: "47.5850000",
  longitude: "-3.0780000",
  logoUrl: "https://s3/s1/logo/logo.png",
  darkLogoUrl: null,
  faviconUrl: null,
  cgv: "<p>CGV</p>",
  legalNotice: null,
  includeCgvInContract: true,
  allowSearchIndexing: true,
  settings: {
    reservationMode: "payment",
    advanceNoticeMinutes: 1440,
    locale: "fr",
    seo: { googleSiteVerification: "abc" },
    social: { instagram: "https://instagram.com/armor" },
    footerNote: "SIRET 123",
    contact: {
      layout: "message",
      primaryChannel: "email",
      phone: false,
      sms: false,
      whatsapp: false,
      whatsappNumber: null,
      email: true,
      form: true,
      formRecipientEmail: null,
      formPhoneField: "hidden",
      intro: "Écrivez-nous",
    },
  },
  theme: {
    mode: "dark",
    primaryColor: "#0d9488",
    heroImages: ["https://s3/s1/logo/hero-1.jpg"],
    heroLayout: "split",
    heroAlign: "end",
    heroVerticalAlign: "center",
    catalogBrowseMode: "categories",
    maxDiscountPercent: 30,
    announcement: { enabled: true, text: "Fermé le 15 août", href: null },
    homeSections: { map: false, reviews: true, reassurance: true },
    shareImageUrl: "https://s3/s1/logo/share.jpg",
    headerPhone: true,
  },
};

const baseline = buildOnlineStoreDefaults(store);

const clone = (values: OnlineStoreFormValues): OnlineStoreFormValues =>
  JSON.parse(JSON.stringify(values)) as OnlineStoreFormValues;

test("defaults read every section from the row", () => {
  assert.equal(baseline.identity.tagline, "Vélos et paddles à Carnac");
  assert.equal(baseline.identity.themeMode, "dark");
  assert.equal(baseline.identity.locale, "fr");
  assert.equal(baseline.home.heroLayout, "split");
  assert.equal(baseline.home.maxDiscountEnabled, true);
  assert.equal(baseline.home.announcementEnabled, true);
  assert.equal(baseline.home.showMap, false);
  assert.equal(baseline.contact.latitude, 47.585);
  assert.equal(baseline.contact.channels.layout, "message");
  assert.equal(baseline.contact.channels.formRecipientEmail, "");
  assert.equal(baseline.contact.social.instagram, "https://instagram.com/armor");
  assert.equal(baseline.contact.social.tiktok, "");
  assert.equal(baseline.contact.headerPhone, true);
  assert.equal(baseline.legal.footerNote, "SIRET 123");
  assert.equal(baseline.seo.shareImageUrl, "https://s3/s1/logo/share.jpg");
  assert.equal(baseline.seo.allowSearchIndexing, true);
});

test("a store without theme or settings gets the storefront defaults", () => {
  const defaults = buildOnlineStoreDefaults({
    ...store,
    tagline: null,
    settings: null,
    theme: null,
    faviconUrl: null,
  });
  assert.equal(defaults.identity.themeMode, "light");
  assert.equal(defaults.identity.primaryColor, "#2563eb");
  assert.equal(defaults.identity.locale, "");
  assert.deepEqual(defaults.home.heroImages, []);
  assert.equal(defaults.home.heroLayout, "split");
  assert.equal(defaults.home.heroAlign, "end");
  assert.equal(defaults.home.heroVerticalAlign, "center");
  assert.equal(defaults.home.maxDiscountEnabled, false);
  assert.equal(defaults.home.showMap, true);
  assert.equal(defaults.contact.channels.layout, "full");
  assert.equal(defaults.contact.headerPhone, false);
  assert.equal(defaults.legal.footerNote, "");
});

test("only the sections that changed are sent", () => {
  const value = clone(baseline);
  value.legal.footerNote = "SIRET 456";
  value.seo.googleSiteVerification = "xyz";

  assert.deepEqual(listDirtySections(value, baseline), ["legal", "seo"]);

  const payload = buildOnlineStorePayload({ value, baseline });
  assert.ok(payload);
  assert.deepEqual(Object.keys(payload), ["legal", "seo"]);
  assert.equal(payload.legal?.footerNote, "SIRET 456");
  assert.equal(payload.seo?.googleSiteVerification, "xyz");
  // The untouched share image is re-sent as is: it is a real URL.
  assert.equal(payload.seo?.shareImageUrl, "https://s3/s1/logo/share.jpg");
});

test("an unchanged form produces an empty payload", () => {
  const payload = buildOnlineStorePayload({ value: clone(baseline), baseline });
  assert.deepEqual(payload, {});
});

test("changing the share image does not resend or overwrite Google ownership", () => {
  const value = clone(baseline);
  value.seo.shareImageUrl = null;
  const payload = buildOnlineStorePayload({ value, baseline });
  assert.deepEqual(payload?.seo, { shareImageUrl: null });
});

test("removing a Google token sends an explicit empty value", () => {
  const value = clone(baseline);
  value.seo.googleSiteVerification = "";
  const payload = buildOnlineStorePayload({ value, baseline });
  assert.equal(payload?.seo?.googleSiteVerification, "");
});

test("hiding the store from search engines sends that alone in the seo section", () => {
  const value = clone(baseline);
  value.seo.allowSearchIndexing = false;
  assert.deepEqual(listDirtySections(value, baseline), ["seo"]);
  const payload = buildOnlineStorePayload({ value, baseline });
  assert.equal(payload?.seo?.allowSearchIndexing, false);
  assert.equal(payload?.seo?.googleSiteVerification, undefined, "Google ownership stays as is");
});

test("a hidden store reads hidden, and showing it again sends true", () => {
  const hidden = buildOnlineStoreDefaults({ ...store, allowSearchIndexing: false });
  assert.equal(hidden.seo.allowSearchIndexing, false);
  const value = clone(hidden);
  value.seo.allowSearchIndexing = true;
  assert.equal(
    buildOnlineStorePayload({ value, baseline: hidden })?.seo?.allowSearchIndexing,
    true,
  );
});

test("another seo change leaves search indexing out of the payload", () => {
  const value = clone(baseline);
  value.seo.googleSiteVerification = "xyz";
  const payload = buildOnlineStorePayload({ value, baseline });
  assert.equal(payload?.seo?.allowSearchIndexing, undefined);
});

test("identity maps the form to the theme and drops the dark logo of a light store", () => {
  const value = clone(baseline);
  value.identity.themeMode = "light";
  value.identity.darkLogoUrl = "https://s3/s1/logo/dark.png";
  value.identity.locale = "";

  const payload = buildOnlineStorePayload({ value, baseline });
  assert.ok(payload?.identity);
  assert.deepEqual(payload.identity.theme, { mode: "light", primaryColor: "#0d9488" });
  assert.equal(payload.identity.darkLogoUrl, null);
  assert.equal(payload.identity.locale, null);
  assert.equal(payload.identity.logoUrl, "https://s3/s1/logo/logo.png");
  assert.equal(payload.identity.faviconUrl, null);
});

test("home folds the discount switch and the announcement into the theme shape", () => {
  const value = clone(baseline);
  value.home.maxDiscountEnabled = false;
  value.home.announcementEnabled = false;

  const payload = buildOnlineStorePayload({ value, baseline });
  assert.ok(payload?.home);
  assert.equal(payload.home.maxDiscountPercent, null);
  assert.deepEqual(payload.home.announcement, {
    enabled: false,
    text: "Fermé le 15 août",
    href: "",
  });
  assert.deepEqual(payload.home.homeSections, { map: false, reviews: true, reassurance: true });
  assert.deepEqual(payload.home.heroImages, ["https://s3/s1/logo/hero-1.jpg"]);
});

test("an untouched legacy base64 logo is left out, an edited one blocks the save", () => {
  const legacyBaseline = buildOnlineStoreDefaults({
    ...store,
    logoUrl: "data:image/png;base64,AAA",
  });

  const untouched = clone(legacyBaseline);
  untouched.identity.name = "Ar Mor";
  const payload = buildOnlineStorePayload({ value: untouched, baseline: legacyBaseline });
  assert.ok(payload?.identity);
  assert.equal("logoUrl" in payload.identity, false);

  const edited = clone(legacyBaseline);
  edited.identity.faviconUrl = "data:image/png;base64,BBB";
  assert.equal(buildOnlineStorePayload({ value: edited, baseline: legacyBaseline }), null);
});

test("reordered legacy hero images block the save, untouched ones are left out", () => {
  const legacyBaseline = buildOnlineStoreDefaults({
    ...store,
    theme: {
      ...store.theme!,
      heroImages: ["data:image/jpeg;base64,AAA", "https://s3/s1/logo/b.jpg"],
    },
  });

  const untouched = clone(legacyBaseline);
  untouched.home.catalogBrowseMode = "products";
  const payload = buildOnlineStorePayload({ value: untouched, baseline: legacyBaseline });
  assert.ok(payload?.home);
  assert.equal("heroImages" in payload.home, false);

  const reordered = clone(legacyBaseline);
  reordered.home.heroImages.reverse();
  assert.equal(buildOnlineStorePayload({ value: reordered, baseline: legacyBaseline }), null);
});

test("replaced and unsaved images cover logos, favicon, hero photos and the share image", () => {
  const value = clone(baseline);
  value.identity.logoUrl = "https://s3/s1/logo/new-logo.png";
  value.identity.faviconUrl = "https://s3/s1/logo/favicon.png";
  value.home.heroImages = ["https://s3/s1/logo/hero-2.jpg"];
  value.seo.shareImageUrl = null;

  assert.deepEqual(listReplacedImages({ value, baseline }), {
    logos: ["https://s3/s1/logo/logo.png"],
    heroes: ["https://s3/s1/logo/hero-1.jpg", "https://s3/s1/logo/share.jpg"],
  });
  assert.deepEqual(listUnsavedImages({ value, baseline }), [
    "https://s3/s1/logo/new-logo.png",
    "https://s3/s1/logo/favicon.png",
    "https://s3/s1/logo/hero-2.jpg",
  ]);
});

test("structural equality ignores reference identity", () => {
  assert.equal(isSameValue({ a: [1, { b: null }] }, { a: [1, { b: null }] }), true);
  assert.equal(isSameValue({ a: 1 }, { a: 1, b: undefined }), true);
  assert.equal(isSameValue([1, 2], [2, 1]), false);
  assert.equal(isSameValue(null, undefined), false);
});

test("hex input accepts pasted values once six digits are there", () => {
  assert.equal(parseHexInput("#2563EB"), "#2563eb");
  assert.equal(parseHexInput("2563eb"), "#2563eb");
  assert.equal(parseHexInput(" #2563EB "), "#2563eb");
  assert.equal(parseHexInput("#25"), null);
});

test("hex input reads three digits as their six-digit colour", () => {
  assert.equal(parseHexInput("#ABC"), "#aabbcc");
  assert.equal(parseHexInput("0f8"), "#00ff88");
});

test("hex input never trims stray characters into a colour", () => {
  assert.equal(parseHexInput("2563EBZ"), null);
  assert.equal(parseHexInput("#2563EB0"), null);
  assert.equal(parseHexInput("12-34-56"), null);
  assert.equal(parseHexInput("#GGGGGG"), null);
  assert.equal(parseHexInput(""), null);
});

test("the sketch keeps a colour while the one being typed is not one", () => {
  const typing = clone(baseline);
  typing.identity.primaryColor = "#2563EBZ";
  assert.equal(getSketchValues(typing, "#0d9488").identity.primaryColor, "#0d9488");
  assert.equal(getSketchValues(typing, "").identity.primaryColor, "#2563eb");
  // The rest of the values are drawn as typed.
  assert.equal(getSketchValues(typing, "#0d9488").identity.name, typing.identity.name);
  assert.equal(getSketchValues(baseline, "#000000"), baseline);
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const schemaIn = (messages: typeof enMessages) =>
  createOnlineStoreFormSchema(
    createTranslator({ locale: "en", messages, namespace: "validation" }) as (
      key: string,
      values?: Record<string, string | number>,
    ) => string,
  );

/** The errors of a parse, field path to its first message. */
const errorsOf = (messages: typeof enMessages, value: OnlineStoreFormValues) => {
  const result = schemaIn(messages).safeParse(value);
  if (result.success) return {};
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) errors[issue.path.join(".")] ??= issue.message;
  return errors;
};

test("the saved values pass the schema", () => {
  assert.deepEqual(errorsOf(enMessages, baseline), {});
});

test("every field the merchant can make invalid gets a translated message", () => {
  const value = clone(baseline);
  value.identity.name = "A";
  value.identity.tagline = `<p>${"a".repeat(241)}</p>`;
  value.identity.primaryColor = "#12ZZ";
  value.home.announcementText = "a".repeat(201);
  value.home.announcementHref = "example.com";
  value.contact.email = "not-an-email";
  value.contact.phone = "0".repeat(51);
  value.contact.address = "a".repeat(1001);
  value.contact.channels.whatsappNumber = "0".repeat(51);
  value.contact.channels.formRecipientEmail = "nobody";
  value.contact.channels.intro = "a".repeat(601);
  value.contact.social.instagram = "instagram.com/armor";
  value.contact.social.website = "www.armor.example";
  value.legal.footerNote = "a".repeat(501);
  value.seo.googleSiteVerification = "a".repeat(501);
  value.home.heroImages = Array.from(
    { length: 6 },
    (_, index) => `https://s3/s1/hero-${index}.jpg`,
  );
  value.home.maxDiscountEnabled = true;
  value.home.maxDiscountPercent = 150;

  assert.deepEqual(errorsOf(enMessages, value), {
    "identity.name": "Minimum 2 characters",
    "identity.tagline": "Maximum 240 characters",
    "identity.primaryColor": "Invalid color format",
    "home.heroImages": "Maximum 5 items",
    "home.maxDiscountPercent": "Maximum value is 100",
    "home.announcementText": "Maximum 200 characters",
    "home.announcementHref": "Invalid URL",
    "contact.email": "Invalid email",
    "contact.phone": "Maximum 50 characters",
    "contact.address": "Maximum 1000 characters",
    "contact.channels.whatsappNumber": "Maximum 50 characters",
    "contact.channels.formRecipientEmail": "Invalid email",
    "contact.channels.intro": "Maximum 600 characters",
    "contact.social.instagram": "Invalid URL",
    "contact.social.website": "Invalid URL",
    "legal.footerNote": "Maximum 500 characters",
    "seo.googleSiteVerification": "Maximum 500 characters",
  });
});

test("messages follow the merchant's language", () => {
  const value = clone(baseline);
  value.identity.name = " ";
  value.identity.primaryColor = "";
  value.contact.social.website = "armor";

  assert.deepEqual(errorsOf(frMessages, value), {
    "identity.name": "Minimum 2 caractères",
    "identity.primaryColor": "Format de couleur invalide",
    "contact.social.website": "URL invalide",
  });
});

test("a value behind a switch that is off is still checked, as the API saves it", () => {
  const value = clone(baseline);
  value.home.announcementEnabled = false;
  value.home.announcementHref = "example.com";
  value.contact.channels.form = false;
  value.contact.channels.formRecipientEmail = "nobody";

  assert.deepEqual(Object.keys(errorsOf(enMessages, value)), [
    "home.announcementHref",
    "contact.channels.formRecipientEmail",
  ]);
});

test("the primary colour takes six hex digits and nothing else", () => {
  assert.equal(isHexColor("#2563eb"), true);
  assert.equal(isHexColor("#2563EB"), true);
  assert.equal(isHexColor("2563eb"), false);
  assert.equal(isHexColor("#2563e"), false);
  assert.equal(isHexColor("#12ZZ"), false);
  assert.equal(isHexColor(""), false);
});

test("invalid fields are the ones holding an error, mounted or not", () => {
  const fieldMeta = {
    "identity.name": { errors: [] },
    "identity.primaryColor": { errors: [{ message: "Invalid color format" }] },
    "contact.social.website": { errors: ["Invalid URL"] },
    "home.announcementHref": undefined,
  };

  assert.deepEqual(listInvalidFieldNames(fieldMeta), [
    "identity.primaryColor",
    "contact.social.website",
  ]);
  assert.equal(hasFieldErrors(fieldMeta, ["identity.name", "contact.social.website"]), true);
  assert.equal(hasFieldErrors(fieldMeta, ["identity.name", "home.announcementHref"]), false);
});

test("the API's own checks decide what the editor accepts", () => {
  const value = clone(baseline);
  value.home.announcementHref = "https://[";
  value.contact.social.instagram = "ftp://instagram.com/armor";
  value.contact.email = `${"a".repeat(251)}@x.fr`;
  value.contact.channels.formRecipientEmail = `${"a".repeat(251)}@x.fr`;
  value.contact.channels.whatsappNumber = `+${"0".repeat(50)}`;
  value.seo.googleSiteVerification = "not a code!";

  assert.deepEqual(errorsOf(enMessages, value), {
    "home.announcementHref": "Invalid URL",
    "contact.email": "Maximum 255 characters",
    "contact.channels.whatsappNumber": "Maximum 50 characters",
    "contact.channels.formRecipientEmail": "Maximum 255 characters",
    "contact.social.instagram": "Invalid URL",
    "seo.googleSiteVerification": enMessages.validation.googleSiteVerification,
  });
});

test("what the editor accepts, the API accepts too", () => {
  const value = clone(baseline);
  value.home.announcementHref = "  https://armor.example/ete  ";
  value.contact.channels.whatsappNumber = `  ${"0".repeat(50)}  `;
  value.contact.channels.formRecipientEmail = " desk@armor.example ";
  value.contact.social.website = "https://armor.example";
  value.legal.footerNote = `${"a".repeat(500)}   `;
  value.seo.googleSiteVerification =
    '<meta name="google-site-verification" content="abc_DEF-123" />';

  assert.deepEqual(errorsOf(enMessages, value), {});
  const payload = buildOnlineStorePayload({ value, baseline });
  assert.ok(payload);
  // The sample's images are not on this test's storage: only the fields typed here count.
  const issues = updateOnlineStoreInputSchema.safeParse(payload).error?.issues ?? [];
  assert.deepEqual(
    issues.filter(
      (issue) => !issue.path.some((key) => key === "heroImages" || key === "shareImageUrl"),
    ),
    [],
  );
});

test("the discount takes a whole percentage", () => {
  const value = clone(baseline);
  value.home.maxDiscountPercent = 12.5;
  assert.deepEqual(errorsOf(enMessages, value), {
    "home.maxDiscountPercent": "Value must be a whole number",
  });
});
