// Graphical style analysis for Louez. Run from the monorepo root:
//   node apps/web/graphical/install/analyze-styles.mjs
// It reads the web app and the shared UI package (`packages/ui`), so the
// analysis root is the monorepo root and every path is relative to it.
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { analyzeAppStyles } from "@graphical/editor/analyze-styles";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

// The landing demos belong to the marketing site: their values stay as authored.
const marketingDemos = /^apps\/web\/(?:app\/demos|components\/landing-demos)\//;
// Storefronts paint with each store's own palette (lib/theme): their colors stay
// as authored, while type, spacing, corners and strokes convert with the back office.
const storefront = /^apps\/web\/(?:app\/\(storefront\)|components\/storefront)\//;

// Colors that only keep their meaning as authored. Graphical's neutrals flip
// in dark `.theme-lagon` (neutral-1 turns #161513), so white and black stay
// white and black: scrims, photo overlays, ticks on status fills, the QR
// code, the signature pad, the sky words. Content keeps its own colors too:
// a store's palette in previews and the partner space (the storefront look),
// an email's colors, artwork, the AI rose, third-party brands.
const colorStaysAuthored = new RegExp(
  "^apps/web/(?:" +
    [
      "app/partner/",
      "components/partners/",
      "app/global-error\\.tsx$",
      "components/online-store/",
      "app/\\(dashboard\\)/onboarding/_components/storefront-preview",
      "app/\\(dashboard\\)/onboarding/branding/",
      "components/dashboard/email-preview\\.tsx$",
    ].join("|") +
    ")",
);
const whiteOrBlack =
  /^(?:#f{3}(?:f{3})?(?:[\da-f]{2})?|#0{3}(?:0{3})?(?:[\da-f]{2})?|rgba?\(\s*(?:255\D+255\D+255|0\D+0\D+0)\b.*\)|oklch\(\s*[01]\s+0\s+0\b.*\)|white|black)$/i;
// The e-mail template's own ground, in the e-mail previews.
const emailGround = /^#f6f9fc$/i;
// The AI rose (oklch hue 340–359): the AI tile, the credits eyebrow.
const aiRose = /^oklch\(\s*[\d.]+\s+[\d.]+\s+3[45]\d(?:\.\d+)?\s*(?:\/[^)]*)?\)$/;
// Stripe's violet; WhatsApp, Facebook and e-mail share icons; the crop chrome over the photo.
const thirdPartyBrand = /^#635bff$/i;
const thirdPartyRule = /share-option-icon--(?:whatsapp|facebook|email)|ReactCrop__/;
const keepsColorMeaning = ({ path: file, value, text }) =>
  storefront.test(file) ||
  colorStaysAuthored.test(file) ||
  whiteOrBlack.test(value) ||
  emailGround.test(value) ||
  aiRose.test(value) ||
  thirdPartyBrand.test(value) ||
  thirdPartyRule.test(text);

// Artwork keeps every value as authored: the feature-intro illustrations, the
// AI credits miniatures and the mascot are drawings placed in pixels, where a
// fitted step would move a stroke, a label or a whole figure. Device chrome is
// artwork too: the online-store sketch's phone and browser frames and the
// phone's status bar are drawn at the device's own sizes (an iPhone's 59, 56
// and 47px concentric corners, its 3px band and 9px bezel, the 17px clock),
// as are the SMS preview's phone and the push-notification banner.
const artwork = new RegExp(
  "^apps/web/(?:" +
    [
      "components/dashboard/shared/feature-intro/[\\w-]+-visual\\.(?:module\\.css|tsx)$",
      "app/\\(dashboard\\)/dashboard/ai-credits/perks/",
      "components/dashboard/ai-mascot/",
      "components/online-store/sketch/sketch-(?:phone-frame|phone-status-bar|browser-frame)\\.tsx$",
      "components/dashboard/(?:sms-preview|push-notification-preview)\\.tsx$",
    ].join("|") +
    ")",
);

// Values whose meaning a fitted step would change, kept as authored:
// - a 1px offset is a hairline nudge or cancels a 1px border (`-mx-px`); the
//   smallest spacing step is 2px;
// - a 99px corner is a pill, under the 100px where the radius fit reads "full";
// - an SVG `stroke-*` width is an icon's line weight, not an edge;
// - the CJK `:lang()` font stacks keep their native fallbacks.
const keepsStructure = ({ family, value, text }) =>
  (family === "spacing" && /^-?1px$/.test(value)) ||
  (family === "radius" && /^99px$/.test(value)) ||
  (family === "border-width" && /(?:^|:)stroke-/.test(text)) ||
  (family === "font-family" && /:lang\(/.test(text));

// A line height that sizes its box rather than its text stays as authored:
// `leading-8` in a `min-h-8` breadcrumb link, an input's `leading-8.5` beside
// its `h-8.5`. It is kept where a source line sets it beside a height of the
// same step, under the same variant (`sm:leading-6.5` with `sm:h-6.5`).
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const classBoundary = "(?:^|[\\s\"'`])";
const classEnd = "(?=[\\s\"'`]|$)";
function leadingSizesBox({ family, path: file, text }) {
  if (family !== "line-height") return false;
  const match = text.match(/^(.*?)leading-([\w.]+)$/);
  if (!match) return false;
  const [variant, step] = [escapeRegExp(match[1]), escapeRegExp(match[2])];
  const leading = new RegExp(`${classBoundary}${variant}leading-${step}${classEnd}`);
  const height = new RegExp(`${classBoundary}${variant}(?:min-)?h-${step}${classEnd}`);
  return linesOf(file).some((source) => leading.test(source) && height.test(source));
}

// Reviewed values a fitted step would change, kept as authored at their owner:
// - the unfinished-settings pill: a 16px line and 2px padding make its 20px height;
// - the storefront's 48px email and contact fields: their input fills the box
//   (`[&_input]:h-full`) and drops input.tsx's 34px line for the font's own;
// - long-form text and quotes read looser than the body style: the login
//   testimonial, the legal pages' intro and sections, a product's description.
//   Each stays beside its text style as a documented override;
// - the storefront hero is pulled under the header by the header's own height
//   (`h-14 md:h-16` in store-header.tsx), in the page and its loading state;
// - the review-booster place search clears its search icon, its reset button
//   and its key hint, which sit at fixed positions. The prominent field's
//   thicker edge eats into its inset: as authored, `pl-[39px]` beside
//   `border-[1.5px]`; converted, the edge token's width taken off `pl-10`.
const keptAtOwner = {
  "apps/web/components/dashboard/settings-nav-unfinished-marker.tsx": ["leading-4"],
  "apps/web/app/(storefront)/[slug]/account/login/login-email-step.tsx": [
    "[&_input]:leading-normal",
  ],
  "apps/web/components/storefront/contact/contact-form.tsx": ["[&_input]:leading-normal"],
  "apps/web/app/(auth)/login/_components/login-social-proof.tsx": ["leading-relaxed"],
  "apps/web/app/(legal)/_components/legal-page.tsx": ["leading-relaxed"],
  "apps/web/app/(storefront)/[slug]/product/[productId]/product-description.tsx": [
    "leading-relaxed",
    "sm:leading-relaxed",
    "prose-li:leading-relaxed",
  ],
  "apps/web/components/storefront/home/store-hero.tsx": ["-mt-14", "md:-mt-16"],
  "apps/web/app/(storefront)/[slug]/(home)/loading.tsx": ["-mt-14", "md:-mt-16"],
  "apps/web/app/(dashboard)/dashboard/settings/review-booster/google-place-search.tsx": [
    "pl-10",
    "pr-10",
    "@min-[40rem]/feature:pr-40",
    "pl-[39px]",
    "border-[1.5px]",
    "pl-[calc(--spacing(10)+var(--border-s)-var(--border-m))]",
  ],
};
const keptAtOwnerUse = ({ path: file, text }) => keptAtOwner[file]?.includes(text) ?? false;

// Components styled by a CSS Module, and the module each one imports as `styles`.
// The analyzer reads every `*.module.css` as CSS, so their declarations are in the
// inventory and convert like any stylesheet. Its class-ownership pass loads only
// JS/TS, though, so each `styles.x` lookup reads as a class source imported from
// outside the analyzed files. That lookup is a hashed class name with no value of
// its own: it is reviewed here, per flagged line, only while the file still imports
// `styles` from its module and the line still reads `styles.`.
const cssModuleOwners = {
  "apps/web/app/(dashboard)/dashboard/ai-credits/perks/advisor-miniature.tsx": "./perks.module.css",
  "apps/web/app/(dashboard)/dashboard/ai-credits/perks/photo-compare.tsx": "./perks.module.css",
  "apps/web/app/(dashboard)/dashboard/ai-credits/perks/voice-miniature.tsx": "./perks.module.css",
  "apps/web/components/dashboard/ai-mascot/ai-mascot.tsx": "./ai-mascot.module.css",
  "apps/web/components/dashboard/settings-nav-unfinished-marker.tsx":
    "./settings-nav-unfinished-marker.module.css",
  "apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx":
    "./advisor-visual.module.css",
  "apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx":
    "./e-invoicing-visual.module.css",
  "apps/web/components/dashboard/shared/feature-intro/feature-visual.tsx":
    "./feature-visual.module.css",
  "apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx":
    "./review-booster-visual.module.css",
  "apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx":
    "./voice-visual.module.css",
};
const sourceLines = new Map();
const linesOf = (file) => {
  if (!sourceLines.has(file))
    sourceLines.set(file, readFileSync(path.join(root, file), "utf8").split("\n"));
  return sourceLines.get(file);
};
// `cn()` merges through tailwind-merge's `extendTailwindMerge` with Graphical's
// classes (packages/utils/src/cn.ts), as the install asks. The analyzer reads only
// an imported `twMerge` or `twJoin` as a class join, so it can't resolve `cn`'s
// merger and reads each class constant passed to `cn()` as app data. These
// constants were reviewed: every use is a `className` or a `cn()` argument.
const CN = "packages/utils/src/cn.ts";
const cnClassConstants = {
  "apps/web/app/(dashboard)/dashboard/customers/[id]/customer-detail-header.tsx": [
    "CONTACT_CHIP",
    "CONTACT_TRIGGER",
  ],
  "apps/web/app/(dashboard)/dashboard/customers/customers-table.tsx": ["fieldsLayout"],
  "apps/web/app/(dashboard)/dashboard/reservations/new/components/new-reservation-custom-item-row.tsx":
    ["iconButtonClass"],
  "apps/web/app/(dashboard)/dashboard/reservations/new/components/new-reservation-product-line-row.tsx":
    ["iconButtonClass"],
  "apps/web/components/dashboard/shared/list-toolbar.tsx": ["LIST_TABLE_FRAME"],
  "apps/web/components/dashboard/ai-chat/chat-messages.tsx": ["LINK_CLASS"],
  "apps/web/components/dashboard/dashboard-notifications-button.tsx": ["ROW_TITLE", "ROW_TILE"],
  "apps/web/components/dashboard/home/first-day-path.tsx": ["linkClassName"],
  "apps/web/components/dashboard/mobile-tab-bar.tsx": ["createItem"],
  "apps/web/components/dashboard/reservations-timeline/timeline-reservation-details.tsx": [
    "rowClassName",
  ],
  "apps/web/components/dashboard/settings-nav-unfinished-marker.tsx": ["PILL_CLASSES"],
  "apps/web/components/dashboard/store-switcher.tsx": ["MENU_ACTION"],
  "apps/web/components/storefront/advisor/advisor-suggestions.tsx": ["SUGGESTION_CLASS_NAME"],
  "apps/web/components/storefront/store-footer.tsx": ["LINK_CLASS_NAME"],
  "apps/web/components/ui/rich-text-editor.tsx": ["CONTENT_MIN_HEIGHT"],
  "packages/ui/src/lib/popup-styles.ts": ["POPUP_SEPARATOR", "POPUP_GROUP_LABEL"],
};
const cnMerges = () => /\bextendTailwindMerge\b/.test(linesOf(CN).join("\n"));
function reviewCnMerger({ path: file, kind, detail }) {
  if (!cnMerges()) return undefined;
  if (
    file === CN &&
    kind === "unresolved-class-source" &&
    /class helper twMerge\b/.test(detail ?? "")
  )
    return "cn's merger: tailwind-merge's extendTailwindMerge with Graphical's classes (graphical-tailwind-merge.ts), a class join like twMerge.";
  const name = detail?.match(/^Class value (\w+) is also consumed as app data/)?.[1];
  if (kind !== "mixed-class-data" || !name || !cnClassConstants[file]?.includes(name))
    return undefined;
  return `Class constant used only in className and cn(); read as data because cn's extendTailwindMerge merger is not traced.`;
}

function reviewCoverage(issue) {
  const cnReview = reviewCnMerger(issue);
  if (cnReview) return cnReview;
  const { path: file, kind, line, detail } = issue;
  const stylesheet = cssModuleOwners[file];
  if (!stylesheet || kind !== "unresolved-class-source" || !line) return undefined;
  if (!detail?.startsWith("The class source styles is imported from outside")) return undefined;
  const lines = linesOf(file);
  const imports = lines.some((text) => text.trim() === `import styles from "${stylesheet}";`);
  if (!imports || !/\bstyles\.\w/.test(lines[line - 1] ?? "")) return undefined;
  return `CSS Modules class lookup: its declarations live in ${stylesheet}, which is analyzed and converted as CSS.`;
}

const inventory = await analyzeAppStyles({
  root,
  roots: [
    "apps/web/app",
    "apps/web/components",
    "apps/web/contexts",
    "apps/web/hooks",
    "apps/web/lib",
    "packages/ui/src",
    "packages/utils/src",
  ],
  appName: "Louez",
  tailwind: true,
  // `rounded-sm` is `calc(var(--radius) - 4px)` (packages/ui globals.css): 4px
  // in the back office, where `.theme-lagon` sets --radius to 0.5rem. The
  // analyzer can't pick one of --radius's two values and falls back to
  // Tailwind 3's 2px, which split the 4px corners between Corner XS and S.
  scales: { borderRadius: { sm: "4px" } },
  exclude: [
    // Rendered where theme.css never loads: PDFs, emails, the dev bench.
    /^apps\/web\/lib\/(?:pdf|email)\//,
    /^apps\/web\/components\/landing-demos\/features\/[\w-]+-email\.tsx$/,
    /^apps\/web\/app\/\(dev\)\//,
    /^apps\/web\/app\/api\//,
    // The nightly legacy fee report's pure core (run by the cron route): it groups
    // log entries under a `class` field, which is data, not a class name.
    /^apps\/web\/lib\/pay-as-you-go\/legacy-fee-repair-core\.ts$/,
  ],
  classify(use) {
    if (marketingDemos.test(use.path) || artwork.test(use.path)) return { preserve: true };
    if (keepsStructure(use) || leadingSizesBox(use) || keptAtOwnerUse(use))
      return { preserve: true };
    if (use.family === "color" && keepsColorMeaning(use)) return { preserve: true };
    return {};
  },
  reviewCoverage,
});

await writeFile(new URL("./style-inventory.json", import.meta.url), JSON.stringify(inventory));
