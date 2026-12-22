import type fr from "@/messages/fr.json";
import { isFeatureDemoScene, type DemoScene, type FeatureDemoScene } from "./policy";

export type DemoMessages = typeof fr;

type MessageTree = { [key: string]: unknown };
const isTree = (value: unknown): value is MessageTree =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The subtree holding only these dotted paths, e.g. `dashboard.settings.api`. */
export const pickMessagePaths = (messages: MessageTree, paths: readonly string[]): MessageTree => {
  const picked: MessageTree = {};
  for (const path of paths) {
    const keys = path.split(".");
    let source: unknown = messages;
    for (const key of keys) source = isTree(source) ? source[key] : undefined;
    if (source === undefined) continue;
    let target = picked;
    for (const key of keys.slice(0, -1)) {
      const next = target[key];
      target = target[key] = isTree(next) ? next : {};
    }
    const last = keys[keys.length - 1];
    const existing = target[last];
    target[last] = isTree(existing) && isTree(source) ? { ...source, ...existing } : source;
  }
  return picked;
};

// What the dashboard frame itself reads: the real sidebar (store card, account menu, what's new),
// the header (breadcrumbs, search, bell, the "New reservation" menu) and the phone's tab bar.
const FRAME_PATHS = [
  "common",
  "errors",
  "auth.logout",
  "upgradeModal",
  "dashboard.navigation",
  "dashboard.sidebar",
  "dashboard.breadcrumbs",
  "dashboard.storeSwitcher",
  // The store's share sheet, opened from its card, the home and the "New reservation" menu.
  "dashboard.visibility.share",
  "dashboard.home.share",
  "dashboard.emailContact",
  "dashboard.whatsNew",
  "dashboard.theme",
  // The privacy policy and the terms, in the account menu.
  "dashboard.legalLinks",
  "dashboard.installPrompt",
  "dashboard.settings.accountSettings.title",
  "dashboard.settings.accountSettings.administration",
  "dashboard.settings.notifications.push",
  "dashboard.settings.subscription.plans",
  "dashboard.settings.settingsNavigation",
  "dashboard.shortcuts",
  "dashboard.headerMenu",
  "dashboard.commandPalette",
  "dashboard.notifications",
  "dashboard.notificationsCenter",
  "dashboard.needsALook",
  "dashboard.calendar.new",
  "dashboard.customers.addCustomer",
  "dashboard.products.addProduct",
];
const SETTINGS_PATHS = [
  ...FRAME_PATHS,
  "dashboard.settings.title",
  "dashboard.settings.settingsNavigation",
  "dashboard.settings.company",
  "dashboard.settings.appearance",
  "dashboard.settings.salesChannels.title",
  "dashboard.settings.hours",
  "dashboard.settings.contact",
  "dashboard.settings.legal",
  "dashboard.settings.seo",
  "dashboard.settings.reservationRules",
  "dashboard.settings.payments.title",
  "dashboard.settings.taxes.title",
  "dashboard.settings.invoicing.title",
  "dashboard.settings.delivery.title",
  "dashboard.settings.inspection.title",
  "dashboard.settings.promoCodes.title",
  "dashboard.settings.notifications.title",
  "dashboard.settings.reviewBooster.title",
  "dashboard.settings.integrations",
  "dashboard.settings.referrals",
  "dashboard.settings.integrationsHub.builtIn.widget.name",
  "dashboard.settings.integrationsHub.builtIn.mcp.name",
  "dashboard.settings.integrationsHub.builtIn.api.name",
  "dashboard.settings.integrationsHub.providers.googleCalendar.name",
  "dashboard.settings.integrationsHub.providers.icsCalendar.name",
  "dashboard.settings.integrationsHub.providers.tulip.name",
  "dashboard.settings.subscription.label",
  "dashboard.settings.export.title",
  "dashboard.settings.admin.title",
];

// What the reservation file reads, for a scene whose bars or rows can open one.
const RESERVATION_FILE_PATHS = [
  "dashboard.home",
  "dashboard.calendar",
  "dashboard.products.form",
  "dashboard.reservations",
  // The card gate's dialog under the file's actions reads its text even while closed.
  "dashboard.reservationGate",
  "dashboard.addressContact",
  "dashboard.testReservation",
  "dashboard.emailContact",
  "dashboard.phoneContact",
  "dashboard.settings.inspection",
  "dashboard.settings.aiAdvisor.conversations",
  // The list's cards: the customer card a name opens.
  "dashboard.customers.totalReservations",
  "dashboard.customers.totalSpent",
  "dashboard.customers.customerSince",
];

// The whole dashboard slice of the landing scenes, for a feature scene that adds to it.
const DASHBOARD_PATHS = [...FRAME_PATHS, ...RESERVATION_FILE_PATHS];

// The inspection itself, and the reservation number its header copies.
const INSPECTION_WIZARD_PATHS = [
  "dashboard.settings.inspection",
  "dashboard.reservations.copyNumber",
  "dashboard.reservations.numberCopied",
  "dashboard.reservations.numberCopyError",
];

// A feature scene that stays away from the reservations pages names the paths it reads, so its
// payload stays small. The others take the whole dashboard slice below.
const FEATURE_PATHS: Partial<Record<FeatureDemoScene, string[]>> = {
  "checkout-delivery": ["common", "errors", "storefront"],
  "checkout-payment": ["common", "errors", "storefront"],
  "portal-account": ["common", "errors", "storefront"],
  "portal-quote": ["common", "errors", "storefront"],
  "portal-login": ["common", "errors", "storefront", "validation"],
  "portal-access": ["common", "errors", "storefront"],
  "storefront-home": ["common", "errors", "storefront"],
  "storefront-extras": ["common", "errors", "storefront"],
  "storefront-quick-add": ["common", "errors", "storefront"],
  "storefront-pricing": ["common", "errors", "storefront"],
  "storefront-product": ["common", "errors", "storefront"],
  "customer-reminders": [...DASHBOARD_PATHS, "dashboard.settings.notifications"],
  "booking-confirmation": ["common", "errors", "storefront", "dashboard.reservations.emailModal"],
  "notification-settings": [...SETTINGS_PATHS, "dashboard.settings.notifications"],
  "customers-search": [...FRAME_PATHS, ...RESERVATION_FILE_PATHS, "dashboard.customers"],
  "customer-detail": [...FRAME_PATHS, ...RESERVATION_FILE_PATHS, "dashboard.customers"],
  "delivery-simulator": [...SETTINGS_PATHS, "dashboard.settings.delivery", "validation"],
  "delivery-settings": [...SETTINGS_PATHS, "dashboard.settings.delivery", "validation"],
  "team-invite": [...FRAME_PATHS, "dashboard.team", "validation"],
  "multi-store-chart": [
    "common",
    "errors",
    "dashboard.multiStore",
    "dashboard.analytics",
    "dashboard.statistics.period",
    "dashboard.theme",
    "dashboard.settings.accountSettings",
    "auth",
  ],
  "multi-store": [
    "common",
    "errors",
    "dashboard.multiStore",
    "dashboard.analytics",
    "dashboard.statistics.period",
    "dashboard.theme",
    "dashboard.settings.accountSettings",
    "auth",
  ],
  "inspection-settings": [...SETTINGS_PATHS, "dashboard.settings.inspection", "validation"],
  "inspection-compare": [...FRAME_PATHS, "dashboard.settings.inspection"],
  "inspection-items": [...FRAME_PATHS, ...INSPECTION_WIZARD_PATHS],
  "inspection-wizard": [...FRAME_PATHS, ...INSPECTION_WIZARD_PATHS],
  "pricing-seasons-promos": [
    ...SETTINGS_PATHS,
    "dashboard.products",
    "dashboard.settings.promoCodes",
    "onboarding.profile.productCategories",
    "validation",
  ],
  "pricing-ladder": [
    ...FRAME_PATHS,
    "dashboard.products",
    // The trades the product form names its examples by.
    "onboarding.profile.productCategories",
    "validation",
  ],
  "product-availability": [
    ...FRAME_PATHS,
    ...RESERVATION_FILE_PATHS,
    "dashboard.products",
    "dashboard.inventory",
    "dashboard.calendar",
    "dashboard.reservations",
    // The product card's base price reads its period with the storefront's unit words.
    "storefront.product.pricingUnit",
  ],
  // A product's timeline bar opens the reservation file, as in the products list.
  "products-filter": [
    ...FRAME_PATHS,
    ...RESERVATION_FILE_PATHS,
    "dashboard.products",
    "dashboard.inventory",
    "dashboard.calendar",
    "dashboard.reservations",
    "storefront.product.pricingUnit",
  ],
  "products-list": [
    ...FRAME_PATHS,
    ...RESERVATION_FILE_PATHS,
    "dashboard.products",
    "dashboard.inventory",
    "dashboard.calendar",
    "dashboard.reservations",
    "storefront.product.pricingUnit",
  ],
  "analytics-fleet": [...FRAME_PATHS, "dashboard.analytics", "dashboard.statistics"],
  "analytics-sales": [...FRAME_PATHS, "dashboard.analytics", "dashboard.statistics"],
  "api-key-permissions": [...SETTINGS_PATHS, "dashboard.settings.api"],
};

// Only the slices a scene renders travel to the browser, in the page's language.
export const getDemoMessages = (scene: DemoScene, messages: DemoMessages) => {
  const paths = isFeatureDemoScene(scene) ? FEATURE_PATHS[scene] : undefined;
  if (paths) return pickMessagePaths(messages, paths);
  if (scene === "advisor") {
    return {
      storefront: { advisor: messages.storefront.advisor, product: messages.storefront.product },
    };
  }
  if (scene === "storefront") {
    return { common: messages.common, errors: messages.errors, storefront: messages.storefront };
  }
  // Dashboard scenes, feature pages included: a reservation can be opened from any of them.
  const dashboard = pickMessagePaths(messages, DASHBOARD_PATHS);
  if (scene === "rental") return { ...dashboard, storefront: messages.storefront };
  return dashboard;
};
