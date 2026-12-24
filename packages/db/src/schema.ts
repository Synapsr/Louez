import type { CustomerFieldValues, CustomerSocialLinks, ProductPromotion } from "@louez/types";
import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  customType,
  date,
  datetime,
  decimal,
  foreignKey,
  index,
  int,
  json,
  longtext,
  mysqlEnum,
  mysqlTable,
  serial,
  primaryKey,
  text,
  timestamp,
  tinyint,
  unique,
  varbinary,
  varchar,
} from "drizzle-orm/mysql-core";
import { nanoid } from "nanoid";

import type {
  AdvisorValidatedCart,
  AiAdvisorSettings,
  AiPhoneSettings,
  BookingAttributeAxis,
  CustomerNotificationSettings,
  EmailSettings,
  En16931InvoiceSnapshot,
  GoogleReview,
  InvoiceBuyerSnapshot,
  InvoiceLineSnapshot,
  InvoiceSellerSnapshot,
  InvoiceVatBreakdownSnapshot,
  LateFeeRule,
  NotificationSettings,
  PricingBreakdown,
  ProductImageHistory,
  ProductSnapshot,
  ProductTaxSettings,
  PromoCodeSnapshot,
  ReservationBillingSnapshot,
  ReservationLocationSnapshot,
  ReviewBoosterSettings,
  StoreSettings,
  StoreTheme,
  UnitAttributes,
} from "@louez/types";
import type { PayAsYouGoConfig, PricingVersion } from "@louez/types";

// Helper for generating IDs
const id = () =>
  varchar("id", { length: 21 })
    .primaryKey()
    .$defaultFn(() => nanoid());

// ============================================================================
// Better Auth Tables
// ============================================================================

/**
 * `users.first_touch_attribution`: the first touch a sign-up came with
 * (apps/web lib/acquisition/first-touch.ts), and the site page and button it
 * was created from (lib/acquisition/site-ref.ts). Every field is optional
 * except the channel derived from the others.
 */
export interface FirstTouchAttributionRecord {
  channel: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  gad_source?: string;
  fbclid?: string;
  landing_path?: string;
  referrer_domain?: string;
  /** When the site saw the touch, ISO 8601. */
  ts?: string;
  /** The louez.io page and button of the click the account was created from. */
  site_ref_page?: string;
  site_ref_cta?: string;
}

export const users = mysqlTable("users", {
  id: id(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }),
  image: text("image"),
  emailVerified: boolean("email_verified").notNull().default(false),
  // Set by whoever gives the account a temporary password: until the user picks
  // their own, the session reaches nothing but the password change
  // (packages/auth temporary-password.ts). Never writable through the auth API.
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  // Acquisition Channel: self-reported "how did you hear about us", captured once
  // on the owner's first Store onboarding. Distinct from Referral Attribution
  // (stores.referredByStoreId), which is the programmatic ?ref= link.
  acquisitionChannel: varchar("acquisition_channel", { length: 32 }),
  acquisitionChannelOther: varchar("acquisition_channel_other", {
    length: 255,
  }),
  // First-touch acquisition origin captured from the signup-origin cookie (e.g. "reeent").
  signupOrigin: varchar("signup_origin", { length: 32 }),
  // First-touch marketing attribution, read once at sign-up from the louez.io
  // site's `louez_attribution` cookie (apps/web lib/acquisition/first-touch.ts):
  // the derived channel and the utm/click ids, never a name or an address,
  // with the site page and button of the click the account was created from.
  // Kept for a server-side ad conversion and the onboarding's completion
  // event. Null when the account was created without a request, or before the column.
  firstTouchAttribution: json("first_touch_attribution").$type<FirstTouchAttributionRecord>(),
  // Self-reported segment ("you are: independent / established store /
  // association / individual"), optional, captured on the profile onboarding step.
  businessType: varchar("business_type", { length: 32 }),
  // Self-reported rental intent, optional, captured once on the profile
  // onboarding step: what they plan to rent out and roughly how many items.
  // Analytics segmentation only (ICP discovery) — never gates features.
  productCategory: varchar("product_category", { length: 32 }),
  fleetSize: varchar("fleet_size", { length: 16 }),
  keyboardShortcuts: json("keyboard_shortcuts").$type<Record<string, string | string[]>>(),
  // What's New reading state, per user rather than per browser: which
  // announcements have been read (`seenIds`) and which contextual "New" badges
  // have been dismissed (`dismissedFeatureIds`). `null` until the first read.
  whatsNewProgress: json("whats_new_progress").$type<{
    dismissedFeatureIds: string[];
    seenIds: string[];
  }>(),
  // Set once the user has been through the "introduce yourself" onboarding
  // step. Google users get a prefilled name but still confirm it once.
  profileCompletedAt: timestamp("profile_completed_at", { mode: "date" }),
  // Informational dashboard notices the user closed for good (ids from
  // packages/api/src/contracts/dismissed-notices.ts). `null` until the first one.
  dismissedNotices: json("dismissed_notices").$type<string[]>(),
  // The user's consent to send data to an AI provider, per feature, each
  // naming the provider it was given for (packages/api/src/contracts/
  // ai-data-consent.ts). `null` until the first one.
  aiDataConsents:
    json("ai_data_consents").$type<Record<string, { provider: string; grantedAt: string }>>(),
  reeentIntroAcknowledgedAt: timestamp("reeent_intro_acknowledged_at", {
    mode: "date",
  }),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});

/**
 * The "account created" conversion owed to Google Ads for an account that came from an
 * ad click (apps/web lib/acquisition/google-ads-conversion-record.ts): one row per account,
 * added at sign-up when the louez.io cookie carried a click id and the upload is
 * configured, then sent by the cron once the click is old enough. The account's id is
 * the conversion's transaction id, so Google counts it once.
 */
export const googleAdsConversions = mysqlTable(
  "google_ads_conversions",
  {
    userId: varchar("user_id", { length: 21 })
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    clickIdType: mysqlEnum("click_id_type", ["gclid", "gbraid", "wbraid"]).notNull(),
    clickId: varchar("click_id", { length: 255 }).notNull(),
    // When the site saw the click (the cookie's `ts`), and when the account was created.
    clickedAt: timestamp("clicked_at", { mode: "date", fsp: 3 }).notNull(),
    convertedAt: timestamp("converted_at", { mode: "date", fsp: 3 }).notNull(),
    // The person's consent to ad_user_data and ad_personalization, as captured at
    // sign-up. Nothing captures it yet: `denied`, never assumed granted.
    adUserDataConsent: mysqlEnum("ad_user_data_consent", ["granted", "denied"]).notNull(),
    adPersonalizationConsent: mysqlEnum("ad_personalization_consent", [
      "granted",
      "denied",
    ]).notNull(),
    // pending → sending → sent; failed retries; expired (click too old) and abandoned
    // (out of attempts) are never sent.
    status: mysqlEnum("status", ["pending", "sending", "sent", "failed", "expired", "abandoned"])
      .default("pending")
      .notNull(),
    attempts: int("attempts").default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at", { mode: "date", fsp: 3 }).notNull(),
    lockedUntil: timestamp("locked_until", { mode: "date", fsp: 3 }),
    // Google's id of the upload that took it, for its diagnostics.
    requestId: varchar("request_id", { length: 255 }),
    lastError: text("last_error"),
    sentAt: timestamp("sent_at", { mode: "date", fsp: 3 }),
    createdAt: timestamp("created_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
  },
  (table) => ({
    dueIdx: index("google_ads_conversions_due_idx").on(table.status, table.nextAttemptAt),
  }),
);

export const accounts = mysqlTable(
  "accounts",
  {
    id: id(),
    userId: varchar("user_id", { length: 21 }).notNull(),
    providerId: varchar("provider", { length: 255 }).notNull(),
    accountId: varchar("provider_account_id", { length: 255 }).notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      mode: "date",
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      mode: "date",
    }),
    scope: varchar("scope", { length: 255 }),
    idToken: text("id_token"),
    password: text("password"),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    providerIdx: unique("accounts_provider_idx").on(table.providerId, table.accountId),
    userIdx: index("accounts_user_idx").on(table.userId),
  }),
);

export const sessions = mysqlTable(
  "sessions",
  {
    id: id(),
    token: varchar("token", { length: 255 }).notNull().unique(),
    userId: varchar("user_id", { length: 21 }).notNull(),
    expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
    ipAddress: varchar("ip_address", { length: 255 }),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    userIdx: index("sessions_user_idx").on(table.userId),
    tokenIdx: index("sessions_token_idx").on(table.token),
  }),
);

// WebAuthn credential IDs are base64url, case-sensitive, and can exceed 255 chars.
// ASCII keeps the unique index below MySQL's 3072-byte index limit.
const credentialId = customType<{ data: string }>({
  dataType: () => "varchar(2048) CHARACTER SET ascii COLLATE ascii_bin",
});

export const passkeyTable = mysqlTable(
  "passkey",
  {
    id: id(),
    name: varchar("name", { length: 100 }),
    publicKey: text("public_key").notNull(),
    userId: varchar("user_id", { length: 21 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credentialID: credentialId("credential_id").notNull(),
    counter: bigint("counter", { mode: "number", unsigned: true }).notNull(),
    deviceType: varchar("device_type", { length: 32 }).notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: varchar("transports", { length: 255 }),
    aaguid: varchar("aaguid", { length: 36 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    unique("passkey_credential_id_unique").on(table.credentialID),
    index("passkey_user_id_idx").on(table.userId),
  ],
);

export const verification = mysqlTable("verification", {
  id: id(),
  identifier: varchar("identifier", { length: 255 }).notNull(),
  // Passkey challenges include the user data and can exceed 255 characters.
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow(),
  updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow(),
});

// Request counters of the auth endpoints (better-auth database rate limiting).
export const authRateLimits = mysqlTable(
  "auth_rate_limits",
  {
    id: id(),
    key: varchar("key", { length: 255 }).notNull(),
    count: int("count").notNull(),
    lastRequest: bigint("last_request", { mode: "number" }).notNull(),
  },
  (table) => ({
    uniqueKey: unique("auth_rate_limits_key_unique").on(table.key),
  }),
);

// ============================================================================
// OAuth for agents (Better Auth jwt, oauth-provider, mcp and cimd plugins)
// ============================================================================
//
// Louez is the authorization server MCP clients (Claude, ChatGPT…) sign in
// through. The column keys are Better Auth's field names. On MySQL the drizzle
// adapter stores Better Auth's `string[]` and `json` fields as JSON text, so
// they are `text` columns here. What a connection may do in Louez lives in
// `api_agent_grants`, not in these tables.

/** OAuth client ids are random strings, or the URL of a Client ID Metadata Document. */
// 255 keeps the composite unique indexes under InnoDB's 3072-byte limit in utf8mb4.
const oauthClientId = (name: string) => varchar(name, { length: 255 });

/** Signing keys of the access tokens. Private keys are encrypted with AUTH_SECRET. */
export const jwks = mysqlTable("jwks", {
  id: id(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  alg: varchar("alg", { length: 32 }),
  crv: varchar("crv", { length: 32 }),
  createdAt: timestamp("created_at", { mode: "date" }).notNull(),
  expiresAt: timestamp("expires_at", { mode: "date" }),
});

export const oauthClients = mysqlTable(
  "oauth_clients",
  {
    id: id(),
    clientId: oauthClientId("client_id").notNull(),
    clientSecret: varchar("client_secret", { length: 255 }),
    /** Set for a client created from a Client ID Metadata Document (CIMD). */
    clientDiscoveryId: varchar("client_discovery_id", { length: 64 }),
    disabled: boolean("disabled").default(false),
    skipConsent: boolean("skip_consent"),
    enableEndSession: boolean("enable_end_session"),
    subjectType: varchar("subject_type", { length: 32 }),
    scopes: text("scopes"),
    clientCredentialsScopes: text("client_credentials_scopes"),
    userId: varchar("user_id", { length: 21 }).references(() => users.id, {
      onDelete: "cascade",
    }),
    createdAt: timestamp("created_at", { mode: "date" }),
    updatedAt: timestamp("updated_at", { mode: "date" }),
    name: varchar("name", { length: 255 }),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts"),
    tos: text("tos"),
    policy: text("policy"),
    softwareId: varchar("software_id", { length: 255 }),
    softwareVersion: varchar("software_version", { length: 255 }),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris"),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: boolean("backchannel_logout_session_required"),
    tokenEndpointAuthMethod: varchar("token_endpoint_auth_method", { length: 64 }),
    applicationType: varchar("application_type", { length: 32 }),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types"),
    responseTypes: text("response_types"),
    requirePKCE: boolean("require_pkce"),
    dpopBoundAccessTokens: boolean("dpop_bound_access_tokens").default(false),
    referenceId: varchar("reference_id", { length: 255 }),
    metadata: text("metadata"),
  },
  (table) => [
    unique("oauth_clients_client_id_unique").on(table.clientId),
    index("oauth_clients_user_id_idx").on(table.userId),
  ],
);

/** A protected resource tokens are issued for: the MCP endpoint, `<app>/api/mcp`. */
export const oauthResources = mysqlTable(
  "oauth_resources",
  {
    id: id(),
    identifier: varchar("identifier", { length: 255 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    accessTokenTtl: int("access_token_ttl"),
    refreshTokenTtl: int("refresh_token_ttl"),
    signingAlgorithm: varchar("signing_algorithm", { length: 32 }),
    signingKeyId: varchar("signing_key_id", { length: 64 }),
    allowedScopes: text("allowed_scopes"),
    customClaims: text("custom_claims"),
    dpopBoundAccessTokensRequired: boolean("dpop_bound_access_tokens_required").default(false),
    disabled: boolean("disabled").default(false),
    createdAt: timestamp("created_at", { mode: "date" }),
    updatedAt: timestamp("updated_at", { mode: "date" }),
    policyVersion: int("policy_version").default(1),
    metadata: text("metadata"),
  },
  (table) => [unique("oauth_resources_identifier_unique").on(table.identifier)],
);

/** Which client may ask tokens for which resource. */
export const oauthClientResources = mysqlTable(
  "oauth_client_resources",
  {
    id: id(),
    clientId: oauthClientId("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    resourceId: varchar("resource_id", { length: 255 })
      .notNull()
      .references(() => oauthResources.identifier, { onDelete: "cascade" }),
    metadata: text("metadata"),
    createdAt: timestamp("created_at", { mode: "date" }),
  },
  (table) => [
    unique("oauth_client_resources_client_resource_unique").on(table.clientId, table.resourceId),
    index("oauth_client_resources_resource_id_idx").on(table.resourceId),
  ],
);

/** Opaque refresh tokens, hashed. Revoking their grant deletes them (`reference_id`). */
export const oauthRefreshTokens = mysqlTable(
  "oauth_refresh_tokens",
  {
    id: id(),
    token: varchar("token", { length: 255 }).notNull(),
    clientId: oauthClientId("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    sessionId: varchar("session_id", { length: 21 }).references(() => sessions.id, {
      onDelete: "set null",
    }),
    userId: varchar("user_id", { length: 21 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /**
     * The grant (`api_agent_grants.id`) the lineage started under. Deleting the
     * grant deletes the row, and a row for a grant that is gone cannot be
     * inserted: a token lineage never outlives its grant, nor joins another.
     */
    referenceId: varchar("reference_id", { length: 21 }).references(() => apiAgentGrants.id, {
      onDelete: "cascade",
    }),
    authorizationCodeId: varchar("authorization_code_id", { length: 255 }),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    expiresAt: timestamp("expires_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }),
    revoked: timestamp("revoked", { mode: "date" }),
    rotatedAt: timestamp("rotated_at", { mode: "date" }),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: timestamp("rotation_replay_expires_at", { mode: "date" }),
    authTime: timestamp("auth_time", { mode: "date" }),
    confirmation: text("confirmation"),
    scopes: text("scopes").notNull(),
  },
  (table) => [
    unique("oauth_refresh_tokens_token_unique").on(table.token),
    index("oauth_refresh_tokens_client_id_idx").on(table.clientId),
    index("oauth_refresh_tokens_session_id_idx").on(table.sessionId),
    index("oauth_refresh_tokens_user_id_idx").on(table.userId),
    index("oauth_refresh_tokens_authorization_code_id_idx").on(table.authorizationCodeId),
  ],
);

/**
 * Opaque access tokens, for a request without a resource. Tokens for the MCP
 * resource are signed JWTs and are not stored.
 */
export const oauthAccessTokens = mysqlTable(
  "oauth_access_tokens",
  {
    id: id(),
    token: varchar("token", { length: 255 }),
    clientId: oauthClientId("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    sessionId: varchar("session_id", { length: 21 }).references(() => sessions.id, {
      onDelete: "set null",
    }),
    userId: varchar("user_id", { length: 21 }).references(() => users.id, {
      onDelete: "cascade",
    }),
    /**
     * The grant (`api_agent_grants.id`) the lineage started under. Deleting the
     * grant deletes the row, and a row for a grant that is gone cannot be
     * inserted: a token lineage never outlives its grant, nor joins another.
     */
    referenceId: varchar("reference_id", { length: 21 }).references(() => apiAgentGrants.id, {
      onDelete: "cascade",
    }),
    authorizationCodeId: varchar("authorization_code_id", { length: 255 }),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    refreshId: varchar("refresh_id", { length: 21 }).references(() => oauthRefreshTokens.id, {
      onDelete: "cascade",
    }),
    expiresAt: timestamp("expires_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }),
    revoked: timestamp("revoked", { mode: "date" }),
    confirmation: text("confirmation"),
    scopes: text("scopes").notNull(),
  },
  (table) => [
    unique("oauth_access_tokens_token_unique").on(table.token),
    index("oauth_access_tokens_client_id_idx").on(table.clientId),
    index("oauth_access_tokens_session_id_idx").on(table.sessionId),
    index("oauth_access_tokens_user_id_idx").on(table.userId),
    index("oauth_access_tokens_authorization_code_id_idx").on(table.authorizationCodeId),
    index("oauth_access_tokens_refresh_id_idx").on(table.refreshId),
  ],
);

/**
 * What a user accepted for a client, as Better Auth sees it (OAuth scopes).
 * Louez's own terms of the connection (stores, rights, confirmation, tool
 * bundles) are in `api_agent_grants`; revoking the grant deletes this row
 * (`reference_id`), so the next authorization asks again.
 */
export const oauthConsents = mysqlTable(
  "oauth_consents",
  {
    id: id(),
    clientId: oauthClientId("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 21 }).references(() => users.id, {
      onDelete: "cascade",
    }),
    /**
     * The grant (`api_agent_grants.id`) the lineage started under. Deleting the
     * grant deletes the row, and a row for a grant that is gone cannot be
     * inserted: a token lineage never outlives its grant, nor joins another.
     */
    referenceId: varchar("reference_id", { length: 21 }).references(() => apiAgentGrants.id, {
      onDelete: "cascade",
    }),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    scopes: text("scopes").notNull(),
    createdAt: timestamp("created_at", { mode: "date" }),
    updatedAt: timestamp("updated_at", { mode: "date" }),
  },
  (table) => [
    index("oauth_consents_client_id_idx").on(table.clientId),
    index("oauth_consents_user_id_idx").on(table.userId),
  ],
);

/** Used `jti` of `private_key_jwt` client assertions, so one cannot be replayed. */
export const oauthClientAssertions = mysqlTable("oauth_client_assertions", {
  id: varchar("id", { length: 64 }).primaryKey(),
  expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
});

// ============================================================================
// Subscriptions (simplified - plans defined in code)
// ============================================================================

export const subscriptionStatus = mysqlEnum("subscription_status", [
  "active",
  "cancelled",
  "past_due",
  "trialing",
]);

export const subscriptions = mysqlTable(
  "subscriptions",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull().unique(),

    // Plan slug (references plans defined in src/lib/plans.ts). The free "start"
    // tier no longer exists; new stores default to pay-as-you-go.
    planSlug: varchar("plan_slug", { length: 50 }).notNull().default("pay_as_you_go"),

    // Billing mode: fixed subscription plan vs usage-based pay-as-you-go.
    // When 'pay_as_you_go', `planSlug` is ignored for limits and the store is
    // billed per rental (see platform_fee / pay_as_you_go_invoices). New stores
    // default to pay-as-you-go.
    billingMode: mysqlEnum("billing_mode", ["subscription", "pay_as_you_go"])
      .default("pay_as_you_go")
      .notNull(),

    // The store's own pay-as-you-go pricing, frozen when the store is created. Changing
    // the offer for new stores never touches it. Null only on
    // legacy rows that the pricing freeze has not reached yet.
    payAsYouGoConfig: json("pay_as_you_go_config").$type<PayAsYouGoConfig>(),

    // Pricing model of the store (see PricingVersion). Every new row sets it; null only on
    // legacy rows the pricing freeze has not reached yet, so it stays nullable for now.
    pricingVersion: varchar("pricing_version", { length: 32 }).$type<PricingVersion>(),

    // Welcome allowance: number of free reservations granted at account creation. While
    // unused credits remain, a rental's pay-as-you-go commission is waived. Editable per
    // store in admin. Usage is derived from the ledger (reservation fees with source 'free').
    freeReservationsGranted: int("free_reservations_granted").notNull().default(0),

    // Status
    status: subscriptionStatus.default("active").notNull(),

    // Stripe (optional - only if Stripe is configured)
    stripeSubscriptionId: varchar("stripe_subscription_id", {
      length: 255,
    }).unique(),
    stripeCustomerId: varchar("stripe_customer_id", { length: 255 }),

    // Billing period
    currentPeriodEnd: timestamp("current_period_end", { mode: "date" }),

    // Cancellation
    cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false),

    // Metadata
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("subscriptions_store_idx").on(table.storeId),
    stripeSubscriptionIdx: index("subscriptions_stripe_subscription_idx").on(
      table.stripeSubscriptionId,
    ),
    stripeCustomerIdx: index("subscriptions_stripe_customer_idx").on(table.stripeCustomerId),
  }),
);

// ============================================================================
// Platform fee ledger & pay-as-you-go invoicing
// ============================================================================

export const platformFeeSource = mysqlEnum("platform_fee_source", [
  "online", // collected at source via the Stripe application fee
  "manual", // reservation fee accrued for the month-end invoice (no Stripe)
  "free", // waived by the store's free-reservation welcome allowance (amount 0)
  "marketplace_online", // reeent fee collected at source via the Stripe application fee
  "marketplace_manual", // reeent fee accrued for the month-end invoice
  "marketplace_waived", // lifetime launch-cohort waiver (amount 0)
]);

export const platformFeeStatus = mysqlEnum("platform_fee_status", [
  "pending", // manual usage/marketplace fee awaiting the month-end invoice
  "collected", // collected at source via the application fee (or settled free row)
  "billed", // included in a paid/sent month-end invoice
  "voided", // reservation cancelled before billing -> not charged
  "reversed", // collected fee refunded (payment refunded)
]);

/**
 * Ledger of platform commissions the application collected (or will collect). A
 * reservation may have one PAYG row (`res:<reservationId>`) and one reeent marketplace
 * row (`mkt:<reservationId>`), each idempotent through the unique `dedupKey`.
 */
export const platformFees = mysqlTable(
  "platform_fee",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    // The payment this fee was collected on (online fees). Null for manual fees.
    paymentId: varchar("payment_id", { length: 21 }),

    // Idempotency key: `res:<reservationId>` (PAYG) or `mkt:<reservationId>` (reeent).
    dedupKey: varchar("dedup_key", { length: 80 }).notNull().unique(),

    amountCents: int("amount_cents").notNull(),
    // How much of `amountCents` has been reversed (refunds/disputes). When it reaches
    // `amountCents` the row is marked `reversed`. Supports partial refunds.
    amountReversedCents: int("amount_reversed_cents").notNull().default(0),
    currency: varchar("currency", { length: 3 }).notNull().default("eur"),

    source: platformFeeSource.notNull(),
    status: platformFeeStatus.notNull(),

    // YYYY-MM the fee is billed in (set when first recorded).
    billingMonth: varchar("billing_month", { length: 7 }).notNull(),
    // 1-based monthly position of a reservation fee, assigned at record time and used
    // to pick the graduated band. The stored `amountCents` is the authoritative,
    // immutable price for the rental (never recomputed from the current config).
    monthlyIndex: int("monthly_index"),

    // Stripe references (for source-collection + reversal on refund).
    stripePaymentIntentId: varchar("stripe_payment_intent_id", { length: 255 }),
    stripeApplicationFeeId: varchar("stripe_application_fee_id", {
      length: 255,
    }),

    // Month-end invoice this fee was rolled into (manual usage/marketplace fees).
    invoiceId: varchar("invoice_id", { length: 21 }),

    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    billedAt: timestamp("billed_at", { mode: "date" }),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    // Covers the hot month-end / usage aggregation filter (store, month, status).
    storeMonthIdx: index("platform_fee_store_month_idx").on(
      table.storeId,
      table.billingMonth,
      table.status,
    ),
    statusIdx: index("platform_fee_status_idx").on(table.status),
    reservationIdx: index("platform_fee_reservation_idx").on(table.reservationId),
    // Covers the refund-reversal lookup (paymentIntent, status).
    paymentIntentIdx: index("platform_fee_payment_intent_idx").on(
      table.stripePaymentIntentId,
      table.status,
    ),
  }),
);

export const payAsYouGoInvoiceStatus = mysqlEnum("payg_invoice_status", [
  "draft",
  "open", // sent / awaiting payment
  "paid",
  "failed",
  "void",
]);

/**
 * One aggregated month-end platform-fee invoice per (store, month). PAYG stores can
 * receive a usage line; every billing mode can receive a reeent marketplace line.
 * Unique by (store, month) so the billing cron is idempotent.
 */
export const payAsYouGoInvoices = mysqlTable(
  "pay_as_you_go_invoices",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    billingMonth: varchar("billing_month", { length: 7 }).notNull(),

    locationCount: int("location_count").notNull().default(0),
    grossAmountCents: int("gross_amount_cents").notNull().default(0), // T(N)
    collectedAtSourceCents: int("collected_at_source_cents").notNull().default(0), // C
    invoicedAmountCents: int("invoiced_amount_cents").notNull().default(0), // T - C
    usageLocationCount: int("usage_location_count").notNull().default(0),
    usageFeeAmountCents: int("usage_fee_amount_cents").notNull().default(0),
    marketplaceReservationCount: int("marketplace_reservation_count").notNull().default(0),
    marketplaceFeeAmountCents: int("marketplace_fee_amount_cents").notNull().default(0),
    currency: varchar("currency", { length: 3 }).notNull().default("eur"),

    status: payAsYouGoInvoiceStatus.default("draft").notNull(),

    stripeInvoiceId: varchar("stripe_invoice_id", { length: 255 }),
    stripeCustomerId: varchar("stripe_customer_id", { length: 255 }),

    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    paidAt: timestamp("paid_at", { mode: "date" }),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    uniqueStoreMonth: unique("payg_invoices_store_month_unique").on(
      table.storeId,
      table.billingMonth,
    ),
    statusIdx: index("payg_invoices_status_idx").on(table.status),
    stripeInvoiceIdx: index("payg_invoices_stripe_invoice_idx").on(table.stripeInvoiceId),
  }),
);

export const referralRewardKind = mysqlEnum("referral_reward_kind", [
  "free_reservations", // pay-as-you-go referrer: granted as freeReservationsGranted
  "invoice_credit", // subscribed referrer: granted as a negative Stripe invoice item
]);

export const referralRewardStatus = mysqlEnum("referral_reward_status", [
  "granted",
  "clawed_back", // qualifying payment refunded/disputed within the clawback window
]);

/**
 * Ledger of Referrer Rewards: one row per Referred Store whose Qualifying Event (first
 * online Reservation payment at/above the minimum) unlocked a reward for its Referrer.
 * Idempotent via the UNIQUE `referred_store_id` (a referral pays out at most once).
 * Carries the Stripe payment references so a refund/dispute can claw the reward back.
 */
export const referralRewards = mysqlTable(
  "referral_rewards",
  {
    id: id(),
    // The Referrer Store that earns the reward.
    referrerStoreId: varchar("referrer_store_id", { length: 21 }).notNull(),
    // The Referred Store whose Qualifying Event unlocked it. Unique => one reward per
    // referred store (the grant idempotency key).
    referredStoreId: varchar("referred_store_id", { length: 21 }).notNull().unique(),
    referredUserId: varchar("referred_user_id", { length: 21 }),

    // The qualifying online Reservation payment.
    qualifyingReservationId: varchar("qualifying_reservation_id", {
      length: 21,
    }),
    qualifyingPaymentId: varchar("qualifying_payment_id", { length: 21 }),
    qualifyingAmountCents: int("qualifying_amount_cents").notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("eur"),

    // Stripe references for clawback lookup (refund keys on charge, dispute on PI).
    stripePaymentIntentId: varchar("stripe_payment_intent_id", { length: 255 }),
    stripeChargeId: varchar("stripe_charge_id", { length: 255 }),
    // The negative invoice item created for an invoice_credit reward (clawback target).
    stripeInvoiceItemId: varchar("stripe_invoice_item_id", { length: 255 }),

    kind: referralRewardKind.notNull(),
    // Free reservations granted (kind='free_reservations'); 0 otherwise.
    freeReservations: int("free_reservations").notNull().default(0),
    // Euro invoice credit in cents (kind='invoice_credit'); 0 otherwise.
    creditCents: int("credit_cents").notNull().default(0),

    // YYYY-MM the reward was granted in (drives the per-referrer monthly cap).
    grantedMonth: varchar("granted_month", { length: 7 }).notNull(),

    status: referralRewardStatus.notNull().default("granted"),

    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    clawedBackAt: timestamp("clawed_back_at", { mode: "date" }),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    // Covers the referrer's reward list and the monthly-cap count.
    referrerMonthIdx: index("referral_rewards_referrer_month_idx").on(
      table.referrerStoreId,
      table.grantedMonth,
    ),
    // Clawback lookups from refund (charge) and dispute (payment intent) events.
    chargeIdx: index("referral_rewards_charge_idx").on(table.stripeChargeId),
    paymentIntentIdx: index("referral_rewards_payment_intent_idx").on(table.stripePaymentIntentId),
  }),
);

// ============================================================================
// Store Members (Multi-store support)
// ============================================================================

export const memberRole = mysqlEnum("member_role", ["owner", "member"]);

export const storeMembers = mysqlTable(
  "store_members",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    userId: varchar("user_id", { length: 21 }).notNull(),
    role: memberRole.default("member").notNull(),
    addedBy: varchar("added_by", { length: 21 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    uniqueMembership: unique("store_members_unique").on(table.storeId, table.userId),
    storeIdx: index("store_members_store_idx").on(table.storeId),
    userIdx: index("store_members_user_idx").on(table.userId),
  }),
);

export const invitationStatus = mysqlEnum("invitation_status", [
  "pending",
  "accepted",
  "expired",
  "cancelled",
]);

export const storeInvitations = mysqlTable(
  "store_invitations",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    role: memberRole.default("member").notNull(),
    token: varchar("token", { length: 64 }).notNull().unique(),
    status: invitationStatus.default("pending").notNull(),
    invitedBy: varchar("invited_by", { length: 21 }).notNull(),
    expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
    acceptedAt: timestamp("accepted_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("store_invitations_store_idx").on(table.storeId),
    emailIdx: index("store_invitations_email_idx").on(table.email),
    tokenIdx: index("store_invitations_token_idx").on(table.token),
  }),
);

// ============================================================================
// Core Tables
// ============================================================================

export const stores = mysqlTable(
  "stores",
  {
    id: id(),
    userId: varchar("user_id", { length: 21 }).notNull(), // Owner - no longer unique for multi-store

    // Identity
    name: varchar("name", { length: 255 }).notNull(),
    slug: varchar("slug", { length: 100 }).notNull().unique(),
    description: text("description"),

    // Contact
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 50 }),
    address: text("address"),
    latitude: decimal("latitude", { precision: 10, scale: 7 }),
    longitude: decimal("longitude", { precision: 10, scale: 7 }),

    // Branding
    logoUrl: longtext("logo_url"),
    darkLogoUrl: longtext("dark_logo_url"),
    faviconUrl: longtext("favicon_url"),
    /** Editor HTML: a short lead under the store name in the home hero; stripped for the default meta description. */
    tagline: text("tagline"),

    // Configuration
    settings: json("settings").$type<StoreSettings>().default({
      reservationMode: "payment",
      minRentalMinutes: 60,
      maxRentalMinutes: null,
      advanceNoticeMinutes: 1440,
      turnoverBufferMinutes: 0,
    }),

    // Theme
    theme: json("theme").$type<StoreTheme>().default({
      mode: "light",
      primaryColor: "#0066FF",
    }),

    // Legal
    cgv: text("cgv"),
    legalNotice: text("legal_notice"),
    includeCgvInContract: boolean("include_cgv_in_contract").default(false).notNull(),

    // Stripe Connect
    stripeAccountId: varchar("stripe_account_id", { length: 255 }),
    stripeOnboardingComplete: boolean("stripe_onboarding_complete").default(false),
    stripeChargesEnabled: boolean("stripe_charges_enabled").default(false),
    // When the store's Stripe account could first take payments: set once, by the
    // first write that finds charges enabled (packages/api services/stripe-connect.ts),
    // which then counts `stripe_connect_completed`. Stores chargeable before the
    // column, or that took a Stripe payment before, got their last update time
    // instead, so none of them counts it again.
    stripeConnectCompletedAt: timestamp("stripe_connect_completed_at", { mode: "date" }),

    // Email settings
    emailSettings: json("email_settings").$type<EmailSettings>().default({
      confirmationEnabled: true,
      reminderPickupEnabled: true,
      reminderReturnEnabled: true,
      replyToEmail: null,
    }),

    // Review Booster settings
    reviewBoosterSettings: json("review_booster_settings").$type<ReviewBoosterSettings>(),

    // AI Advisor settings (storefront customer-facing assistant)
    aiAdvisorSettings: json("ai_advisor_settings").$type<AiAdvisorSettings>(),

    // AI Phone receptionist settings (inbound voice channel)
    aiPhoneSettings: json("ai_phone_settings").$type<AiPhoneSettings>(),

    // Notification settings (admin notifications)
    notificationSettings: json("notification_settings").$type<NotificationSettings>(),
    discordWebhookUrl: varchar("discord_webhook_url", { length: 500 }),
    ownerPhone: varchar("owner_phone", { length: 20 }),

    // Customer notification settings (notifications sent to customers)
    customerNotificationSettings: json(
      "customer_notification_settings",
    ).$type<CustomerNotificationSettings>(),

    // Calendar export
    icsToken: varchar("ics_token", { length: 32 }),

    // Referral system
    referralCode: varchar("referral_code", { length: 12 }).unique(),
    referredByUserId: varchar("referred_by_user_id", { length: 21 }),
    referredByStoreId: varchar("referred_by_store_id", { length: 21 }),
    signupOrigin: varchar("signup_origin", { length: 32 }),

    // Trial period (platform admin only)
    trialDays: int("trial_days").default(0).notNull(),

    // Subscription discount (platform admin only)
    discountPercent: int("discount_percent").default(0).notNull(),
    discountDurationMonths: int("discount_duration_months").default(0).notNull(),
    stripeCouponId: varchar("stripe_coupon_id", { length: 255 }),

    // The dashboard's offer of a Louez plan to a store a plan would have cost less
    // (apps/web lib/billing/plan-offer.ts): when its card was last closed (hidden 30
    // days), and when the owner was emailed about it (once, ever). Null until then.
    planOfferDismissedAt: timestamp("plan_offer_dismissed_at", { mode: "date" }),
    planOfferNotifiedAt: timestamp("plan_offer_notified_at", { mode: "date" }),

    // When the home's banner offering a store on an account the platform manages its
    // own Stripe account was last closed (hidden 30 days, apps/web
    // lib/stripe/account-migration-core.ts). The payment settings keep offering it.
    stripeMigrationBannerDismissedAt: timestamp("stripe_migration_banner_dismissed_at", {
      mode: "date",
    }),

    // When the rules that decide what a unit holds last changed (the turnover
    // buffer, whether pending bookings block): a unit conflict they make
    // counts from then in the inbox. Null until the first change.
    availabilityRulesChangedAt: timestamp("availability_rules_changed_at", { mode: "date" }),

    // When the store last set, changed or removed its deposit return deadline
    // (`settings.depositReturnDeadlineDays`): a deposit return it makes overdue
    // counts from then in the inbox. Null until the first change.
    depositReturnDeadlineChangedAt: timestamp("deposit_return_deadline_changed_at", {
      mode: "date",
    }),

    // Whether search engines and AI assistants may index the storefront. False: every
    // page says noindex, nofollow, robots.txt disallows the whole site, the sitemap is
    // empty, llms.txt answers 404 and the store stays off the marketplace.
    allowSearchIndexing: boolean("allow_search_indexing").default(true).notNull(),

    // Legacy sandbox store pending expiry. Browser demos have no database rows.
    // Set: nothing leaves the store (no e-mail, SMS, push, Stripe, paid AI), and it
    // stays out of search engines, the marketplace, KPIs and billing
    // (packages/db demo-stores.ts). Deleted with its owner once it expires.
    demoVertical: varchar("demo_vertical", { length: 32 }),
    demoExpiresAt: timestamp("demo_expires_at", { mode: "date" }),
    // Null for legacy sandboxes that were never claimed.
    demoClaimedAt: timestamp("demo_claimed_at", { mode: "date" }),

    // Metadata
    onboardingCompleted: boolean("onboarding_completed").default(false),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    slugIdx: index("stores_slug_idx").on(table.slug),
    userIdx: index("stores_user_idx").on(table.userId),
    referralCodeIdx: index("stores_referral_code_idx").on(table.referralCode),
    demoExpiresIdx: index("stores_demo_expires_idx").on(table.demoExpiresAt),
    // The pool's claim walks it in creation order and locks one row at a time.
    demoPoolIdx: index("stores_demo_pool_idx").on(
      table.demoVertical,
      table.demoClaimedAt,
      table.createdAt,
    ),
  }),
);

/**
 * Every Stripe Connect account a store has had, kept so the payments, refunds,
 * holds and disputes of an account the store left are still the store's
 * (packages/api services/stripe-connect.ts). `active` is the account
 * `stores.stripe_account_id` holds; `onboarding` is the account a store moves to,
 * not chargeable yet, while the active one keeps taking payments;
 * `legacy_refund_only` is an account the store left, read and refunded, never
 * charged again; `canceled` is an onboarding the store gave up. Stores of one
 * merchant may share an account: each has its own row for it.
 */
export const storeStripeAccounts = mysqlTable(
  "store_stripe_accounts",
  {
    id: varchar("id", { length: 21 }).primaryKey(),
    storeId: varchar("store_id", { length: 21 })
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    stripeAccountId: varchar("stripe_account_id", { length: 255 }).notNull(),
    status: mysqlEnum("status", [
      "active",
      "onboarding",
      "legacy_refund_only",
      "canceled",
    ]).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    // When it became the store's active account; null while it never was, or when
    // Louez learnt of it only once the store had left it.
    activatedAt: timestamp("activated_at", { mode: "date" }),
    // When Stripe said the platform lost access to it: null while it did not.
    deauthorizedAt: timestamp("deauthorized_at", { mode: "date" }),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().onUpdateNow().notNull(),
  },
  (table) => ({
    storeAccountUnique: unique("store_stripe_accounts_store_account_unique").on(
      table.storeId,
      table.stripeAccountId,
    ),
    storeStatusIdx: index("store_stripe_accounts_store_status_idx").on(table.storeId, table.status),
    // The stores of an account, as Stripe's events name it.
    stripeAccountIdx: index("store_stripe_accounts_stripe_account_idx").on(table.stripeAccountId),
  }),
);

export type StoreStripeAccountStatus = (typeof storeStripeAccounts.$inferSelect)["status"];

/**
 * The features a store has in addition to its plan (`feature`: an on/off key of
 * PlanFeatures). getStorePlan switches them on (apps/web lib/plan-limits.ts); a key the
 * app does not know is ignored.
 */
export const storeExtraFeatures = mysqlTable(
  "store_extra_features",
  {
    storeId: varchar("store_id", { length: 21 })
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    feature: varchar("feature", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.storeId, table.feature] })],
);

/** A receipt commits with both prepaid movements. Keep it after consumption so
 * a repeated or out-of-order instruction can never add credit again. */
export const storeCreditGrants = mysqlTable(
  "store_credit_grants",
  {
    storeId: varchar("store_id", { length: 21 })
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    version: int("version", { unsigned: true }).notNull(),
    id: char("id", { length: 36 }).notNull(),
    sms: int("sms", { unsigned: true }).notNull(),
    ai: int("ai", { unsigned: true }).notNull(),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.storeId, t.version] }),
    unique("store_credit_grants_id").on(t.id),
  ],
);

/** Last signed plan instruction and its application in this store. Keep the
 * version after withdrawal or expiry so a repeated message cannot reopen it. */
export const storePlanTerms = mysqlTable(
  "store_plan_terms",
  {
    storeId: varchar("store_id", { length: 21 })
      .primaryKey()
      .references(() => stores.id, { onDelete: "cascade" }),
    version: int("version", { unsigned: true }).notNull(),
    terms: json("terms"),
    state: mysqlEnum("state", [
      "available",
      "checkout",
      "active",
      "accepted",
      "ended",
      "blocked",
    ]).notNull(),
    startedAt: datetime("started_at", { mode: "date", fsp: 3 }),
    endsAt: datetime("ends_at", { mode: "date", fsp: 3 }),
    checkoutUntil: datetime("checkout_until", { mode: "date", fsp: 3 }),
    checkoutId: varchar("checkout_id", { length: 255 }),
  },
  (t) => [
    index("store_plan_terms_expiry").on(t.state, t.endsAt),
    index("store_plan_terms_checkout").on(t.state, t.checkoutUntil),
  ],
);

export const storeLegalProfiles = mysqlTable(
  "store_legal_profiles",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    legalName: varchar("legal_name", { length: 255 }).notNull(),
    legalForm: varchar("legal_form", { length: 100 }).notNull(),
    companyNumber: varchar("company_number", { length: 64 }).notNull(),
    companyNumberScheme: mysqlEnum("company_number_scheme", ["fr_siren", "be_bce"]),
    siret: varchar("siret", { length: 14 }),
    vatNumber: varchar("vat_number", { length: 64 }),
    rcsCity: varchar("rcs_city", { length: 255 }),
    shareCapital: decimal("share_capital", { precision: 10, scale: 2 }),
    registeredAddress: text("registered_address").notNull(),
    registeredAddressComplement: text("registered_address_complement"),
    registeredPostalCode: varchar("registered_postal_code", {
      length: 20,
    }).notNull(),
    registeredCity: varchar("registered_city", { length: 255 }).notNull(),
    country: varchar("country", { length: 2 }).notNull(),
    invoicingEnabled: boolean("invoicing_enabled").default(false).notNull(),
    vatRegime: mysqlEnum("vat_regime", ["monthly", "quarterly", "simplified", "vat_exemption"]),
    hasVatOnDebits: boolean("has_vat_on_debits").default(false).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeUnique: unique("store_legal_profiles_store_unique").on(table.storeId),
    storeIdx: index("store_legal_profiles_store_idx").on(table.storeId),
  }),
);

// ============================================================================
// Integrations
// ============================================================================

export const storeIntegrations = mysqlTable(
  "store_integrations",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    providerKey: varchar("provider_key", { length: 80 }).notNull(),
    category: varchar("category", { length: 60 }).notNull(),
    enabled: boolean("enabled").default(false).notNull(),
    connectedByUserId: varchar("connected_by_user_id", { length: 21 }),
    providerAccountEmail: varchar("provider_account_email", { length: 255 }),
    status: mysqlEnum("status", ["disabled", "active", "needs_reconnect", "error", "syncing"])
      .default("disabled")
      .notNull(),
    lastHealthCheckAt: timestamp("last_health_check_at", { mode: "date" }),
    lastErrorCode: varchar("last_error_code", { length: 120 }),
    lastErrorMessage: text("last_error_message"),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeProviderUnique: unique("store_integrations_store_provider_unique").on(
      table.storeId,
      table.providerKey,
    ),
    storeIdx: index("store_integrations_store_idx").on(table.storeId),
    providerIdx: index("store_integrations_provider_idx").on(table.providerKey),
    statusIdx: index("store_integrations_status_idx").on(table.status),
  }),
);

export const integrationCredentials = mysqlTable(
  "integration_credentials",
  {
    id: id(),
    integrationId: varchar("integration_id", { length: 21 }).notNull(),
    credentialKind: mysqlEnum("credential_kind", ["oauth", "api_key"]).default("oauth").notNull(),
    accessTokenEncrypted: text("access_token_encrypted"),
    refreshTokenEncrypted: text("refresh_token_encrypted"),
    expiresAt: timestamp("expires_at", { mode: "date" }),
    scopes: text("scopes"),
    keyVersion: int("key_version").default(1).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    integrationUnique: unique("integration_credentials_integration_unique").on(table.integrationId),
    integrationIdx: index("integration_credentials_integration_idx").on(table.integrationId),
  }),
);

export const storeCalendarIntegrations = mysqlTable(
  "store_calendar_integrations",
  {
    id: id(),
    integrationId: varchar("integration_id", { length: 21 }).notNull(),
    calendarId: varchar("calendar_id", { length: 255 }),
    calendarName: varchar("calendar_name", { length: 255 }),
    syncPendingReservations: boolean("sync_pending_reservations").default(true).notNull(),
    cancelledReservationBehavior: mysqlEnum("cancelled_reservation_behavior", ["show", "hide"])
      .default("show")
      .notNull(),
    backfillMonths: int("backfill_months").default(12).notNull(),
    backfillPastDays: int("backfill_past_days").default(30).notNull(),
    lastSyncAt: timestamp("last_sync_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    integrationUnique: unique("store_calendar_integrations_integration_unique").on(
      table.integrationId,
    ),
    integrationIdx: index("store_calendar_integrations_integration_idx").on(table.integrationId),
  }),
);

export const storeTulipIntegrations = mysqlTable(
  "store_tulip_integrations",
  {
    id: id(),
    integrationId: varchar("integration_id", { length: 21 }).notNull(),
    renterUid: varchar("renter_uid", { length: 120 }),
    archivedRenterUid: varchar("archived_renter_uid", { length: 120 }),
    publicMode: mysqlEnum("public_mode", ["required", "optional", "no_public"])
      .default("optional")
      .notNull(),
    connectedAt: timestamp("connected_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    integrationUnique: unique("store_tulip_integrations_integration_unique").on(
      table.integrationId,
    ),
    integrationIdx: index("store_tulip_integrations_integration_idx").on(table.integrationId),
    renterUidIdx: index("store_tulip_integrations_renter_uid_idx").on(table.renterUid),
  }),
);

export const storeMarketplaceChannels = mysqlTable(
  "store_marketplace_channels",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull().unique(),
    enabledByOwner: boolean("enabled_by_owner").default(false).notNull(),
    ownerDecidedAt: timestamp("owner_decided_at", { mode: "date" }),
    status: mysqlEnum("status", ["setup_required", "pending", "published", "paused", "disabled"])
      .default("setup_required")
      .notNull(),
    publishedAt: timestamp("published_at", { mode: "date" }),
    lifetimeFeeWaiverAt: timestamp("lifetime_fee_waiver_at", { mode: "date" }),
    cohortRank: int("cohort_rank"),
    disabledAt: timestamp("disabled_at", { mode: "date" }),
    termsAcceptedAt: timestamp("terms_accepted_at", { mode: "date" }),
    consentBasis: mysqlEnum("consent_basis", ["explicit", "terms_update"])
      .default("explicit")
      .notNull(),
    claimedBusinessId: varchar("claimed_business_id", { length: 255 }),
    claimConfirmedAt: timestamp("claim_confirmed_at", { mode: "date" }),
    statusReason: varchar("status_reason", { length: 255 }),
    version: int("version").default(1).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    statusUpdatedIdx: index("store_marketplace_channels_status_updated_idx").on(
      table.status,
      table.updatedAt,
    ),
    cohortRankUnique: unique("store_marketplace_channels_cohort_rank_unique").on(table.cohortRank),
  }),
);

export const storeMarketplaceCategoryMappings = mysqlTable(
  "store_marketplace_category_mappings",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    categoryId: varchar("category_id", { length: 21 }).notNull(),
    marketplaceCategorySlug: varchar("marketplace_category_slug", {
      length: 160,
    }).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeCategoryUnique: unique("store_marketplace_category_mappings_store_category_unique").on(
      table.storeId,
      table.categoryId,
    ),
    storeIdx: index("store_marketplace_category_mappings_store_idx").on(table.storeId),
    categoryIdx: index("store_marketplace_category_mappings_category_idx").on(table.categoryId),
  }),
);

/**
 * The "Se faire connaître" guide (docs/product/visibilite-boutiques.md): one
 * row per step the store has decided, done or not for it. A step without a
 * row is still to do. `step` is a key of `VISIBILITY_STEP_KEYS` (packages/api
 * contracts/visibility.ts), kept as text so a step can be added without a
 * migration.
 */
export const storeVisibilitySteps = mysqlTable(
  "store_visibility_steps",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    step: varchar("step", { length: 40 }).notNull(),
    status: mysqlEnum("status", ["done", "skipped"]).notNull(),
    // Who decided; null once their account is deleted.
    userId: varchar("user_id", { length: 21 }),
    decidedAt: timestamp("decided_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeStepUnique: unique("store_visibility_steps_store_step_unique").on(
      table.storeId,
      table.step,
    ),
  }),
);

/**
 * How often AI crawlers read a storefront, per day: a count only, never an
 * address, a user agent or a page (docs/product/visibilite-boutiques.md, phase 3).
 * `crawler` is an AI_CRAWLERS key (packages/api contracts/ai-visibility.ts),
 * `resource` what it read: a page, or the store's llms.txt files.
 */
export const storeAiCrawls = mysqlTable(
  "store_ai_crawls",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    day: date("day", { mode: "string" }).notNull(),
    crawler: varchar("crawler", { length: 32 }).notNull(),
    resource: mysqlEnum("resource", ["page", "llms_txt"]).notNull(),
    hits: int("hits").default(0).notNull(),
  },
  (table) => ({
    storeDayCrawlerUnique: unique("store_ai_crawls_store_day_crawler_resource_unique").on(
      table.storeId,
      table.day,
      table.crawler,
      table.resource,
    ),
  }),
);

/**
 * A store's local partners (docs/product/liens-partenaires.md): a campsite, a
 * hotel, a tourist office that sends customers through its own link
 * (`?partner=<code>`). The store sets their commission and pays them itself;
 * no money goes through Louez. `statementToken` opens the partner's read-only
 * statement, without an account. Archived partners attribute nothing new.
 */
export const storePartners = mysqlTable(
  "store_partners",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    contactName: varchar("contact_name", { length: 120 }),
    contactEmail: varchar("contact_email", { length: 255 }),
    contactPhone: varchar("contact_phone", { length: 40 }),
    // What the link carries, unique in the store (PARTNER_CODE_PATTERN).
    code: varchar("code", { length: 40 }).notNull(),
    commissionType: mysqlEnum("commission_type", ["percent", "fixed"]).notNull(),
    // A percentage (10.00 is 10 %) or an amount in the store's currency.
    commissionValue: decimal("commission_value", { precision: 10, scale: 2 }).notNull(),
    statementToken: varchar("statement_token", { length: 43 }).notNull(),
    // The customer perk of the partner's link: one of the store's promo codes,
    // applied at checkout when the visitor came through the link. Null: none.
    promoCodeId: varchar("promo_code_id", { length: 21 }),
    // The partner's e-mail notifications, set from its own space: where they
    // go (null: the contact e-mail) and which ones it wants.
    notifyEmail: varchar("notify_email", { length: 255 }),
    notifyBookings: boolean("notify_bookings").default(true).notNull(),
    notifyPayouts: boolean("notify_payouts").default(true).notNull(),
    notifyStatements: boolean("notify_statements").default(true).notNull(),
    // The last month (`YYYY-MM`) whose statement e-mail was queued: one per month.
    statementSentMonth: varchar("statement_sent_month", { length: 7 }),
    archivedAt: timestamp("archived_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeCodeUnique: unique("store_partners_store_code_unique").on(table.storeId, table.code),
    statementTokenUnique: unique("store_partners_statement_token_unique").on(table.statementToken),
  }),
);

/** A store's settings for Liens partenaires, one row once it changed one. */
export const storePartnerSettings = mysqlTable("store_partner_settings", {
  storeId: varchar("store_id", { length: 21 }).primaryKey(),
  // How long a partner link holds, from the click to the booking
  // (PARTNER_ATTRIBUTION_DAY_OPTIONS in @louez/api/contracts/partner-code).
  attributionDays: int("attribution_days").default(30).notNull(),
  updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});

/**
 * A reservation attributed to a partner, one at most. The commission rule is
 * copied from the partner when it is attributed: a later change of rate leaves
 * it as it was. Its amount follows the reservation unless the store adjusted
 * it; its state is read from the reservation's status.
 */
export const partnerBookings = mysqlTable(
  "partner_bookings",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    partnerId: varchar("partner_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    commissionType: mysqlEnum("commission_type", ["percent", "fixed"]).notNull(),
    commissionValue: decimal("commission_value", { precision: 10, scale: 2 }).notNull(),
    // `link`: the storefront's partner cookie at checkout; `code`: the partner's
    // code typed by the customer at checkout; `manual`: the store chose.
    origin: mysqlEnum("origin", ["link", "code", "manual"]).notNull(),
    // What the store decided to owe instead of the rule's amount (a partial
    // refund, a goodwill gesture), and why. Null: the rule applies.
    adjustedAmount: decimal("adjusted_amount", { precision: 10, scale: 2 }),
    adjustmentNote: varchar("adjustment_note", { length: 200 }),
    // Who attributed it by hand; null for a link, or once their account is deleted.
    attributedBy: varchar("attributed_by", { length: 21 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    reservationUnique: unique("partner_bookings_reservation_unique").on(table.reservationId),
    storePartnerIdx: index("partner_bookings_store_partner_idx").on(table.storeId, table.partnerId),
  }),
);

/**
 * What the store says it paid a partner for a month (`YYYY-MM`, the month the
 * rentals ended, in the store's timezone). Louez moves no money: this is the
 * store's own record, so its statement shows what is left to pay.
 */
export const partnerPayouts = mysqlTable(
  "partner_payouts",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    partnerId: varchar("partner_id", { length: 21 }).notNull(),
    month: varchar("month", { length: 7 }).notNull(),
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    // Who marked it paid; null once their account is deleted.
    userId: varchar("user_id", { length: 21 }),
    paidAt: timestamp("paid_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storePartnerMonthIdx: index("partner_payouts_store_partner_month_idx").on(
      table.storeId,
      table.partnerId,
      table.month,
    ),
  }),
);

export const marketplaceCatalogTombstones = mysqlTable(
  "marketplace_catalog_tombstones",
  {
    id: id(),
    entityType: mysqlEnum("entity_type", ["store", "product"]).notNull(),
    entityId: varchar("entity_id", { length: 21 }).notNull(),
    deletedAt: timestamp("deleted_at", { mode: "date" }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    deletedAtIdIdx: index("marketplace_catalog_tombstones_deleted_at_id_idx").on(
      table.deletedAt,
      table.id,
    ),
    entityIdx: index("marketplace_catalog_tombstones_entity_idx").on(
      table.entityType,
      table.entityId,
    ),
  }),
);

export type StoreMarketplaceChannel = typeof storeMarketplaceChannels.$inferSelect;
export type NewStoreMarketplaceChannel = typeof storeMarketplaceChannels.$inferInsert;
export type StoreMarketplaceCategoryMapping = typeof storeMarketplaceCategoryMappings.$inferSelect;
export type NewStoreMarketplaceCategoryMapping =
  typeof storeMarketplaceCategoryMappings.$inferInsert;
export type MarketplaceCatalogTombstone = typeof marketplaceCatalogTombstones.$inferSelect;
export type NewMarketplaceCatalogTombstone = typeof marketplaceCatalogTombstones.$inferInsert;

export const storeSuperPdpIntegrations = mysqlTable(
  "store_super_pdp_integrations",
  {
    id: id(),
    integrationId: varchar("integration_id", { length: 21 }).notNull(),
    environment: mysqlEnum("environment", ["sandbox", "production"]).default("sandbox").notNull(),
    superPdpCompanyId: varchar("super_pdp_company_id", { length: 255 }),
    companyVerificationStatus: varchar("company_verification_status", {
      length: 64,
    }),
    directoryEntryId: varchar("directory_entry_id", { length: 255 }),
    directoryEntryStatus: mysqlEnum("directory_entry_status", ["pending", "created", "error"]),
    sendAndReceive: boolean("send_and_receive").default(true).notNull(),
    lastEventCursor: varchar("last_event_cursor", { length: 255 }),
    connectedAt: timestamp("connected_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    integrationUnique: unique("store_super_pdp_integrations_integration_unique").on(
      table.integrationId,
    ),
    integrationIdx: index("store_super_pdp_integrations_integration_idx").on(table.integrationId),
    companyIdx: index("store_super_pdp_integrations_company_idx").on(table.superPdpCompanyId),
  }),
);

export const reservationCalendarEvents = mysqlTable(
  "reservation_calendar_events",
  {
    id: id(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    integrationId: varchar("integration_id", { length: 21 }).notNull(),
    providerEventId: varchar("provider_event_id", { length: 255 }),
    payloadHash: varchar("payload_hash", { length: 64 }),
    syncStatus: mysqlEnum("sync_status", ["pending", "synced", "failed"])
      .default("pending")
      .notNull(),
    attemptCount: int("attempt_count").default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at", { mode: "date" }).defaultNow().notNull(),
    lastSyncedAt: timestamp("last_synced_at", { mode: "date" }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    reservationIntegrationUnique: unique(
      "reservation_calendar_events_reservation_integration_unique",
    ).on(table.reservationId, table.integrationId),
    reservationIdx: index("reservation_calendar_events_reservation_idx").on(table.reservationId),
    integrationIdx: index("reservation_calendar_events_integration_idx").on(table.integrationId),
    syncIdx: index("reservation_calendar_events_sync_idx").on(
      table.syncStatus,
      table.nextAttemptAt,
    ),
  }),
);

export const storeLocations = mysqlTable(
  "store_locations",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 })
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    address: text("address").notNull(),
    city: varchar("city", { length: 255 }),
    postalCode: varchar("postal_code", { length: 20 }),
    country: varchar("country", { length: 2 }).default("FR"),
    latitude: decimal("latitude", { precision: 10, scale: 7 }),
    longitude: decimal("longitude", { precision: 10, scale: 7 }),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("store_locations_store_idx").on(table.storeId),
    activeIdx: index("store_locations_active_idx").on(table.storeId, table.isActive),
  }),
);

export const categories = mysqlTable(
  "categories",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    /**
     * URL segment of the storefront category page (`?category=velos`),
     * unique per store. Null on rows created before slugs existed; the
     * storefront then falls back to the id.
     */
    slug: varchar("slug", { length: 80 }),
    description: text("description"),
    imageUrl: text("image_url"),
    order: int("order").default(0),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("categories_store_idx").on(table.storeId),
    storeSlugIdx: unique("categories_store_slug_idx").on(table.storeId, table.slug),
  }),
);

// ============================================================================
// Variant Definitions (store-level shared catalog: Size, Color, Material...)
// ============================================================================

export const variantDefinitions = mysqlTable(
  "variant_definitions",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    // Canonical axis key (normalizeAxisKey of the label), matches
    // products.bookingAttributeAxes[].key and product_units.attributes keys.
    key: varchar("key", { length: 32 }).notNull(),
    label: varchar("label", { length: 50 }).notNull(),
    // Drives the presentation: color → swatches, size → ordered chips.
    kind: mysqlEnum("kind", ["size", "color", "custom"]).notNull().default("custom"),
    isActive: boolean("is_active").notNull().default(true),
    position: int("position").notNull().default(0),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("variant_definitions_store_idx").on(table.storeId),
    uniqueStoreKey: unique("variant_definitions_store_key_unique").on(table.storeId, table.key),
  }),
);

export const variantValues = mysqlTable(
  "variant_values",
  {
    id: id(),
    definitionId: varchar("definition_id", { length: 21 }).notNull(),
    // Stored label is the canonical value shared across products; units
    // reference it by label in product_units.attributes.
    label: varchar("label", { length: 100 }).notNull(),
    colorHex: varchar("color_hex", { length: 7 }),
    position: int("position").notNull().default(0),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    definitionIdx: index("variant_values_definition_idx").on(table.definitionId),
    uniqueDefinitionLabel: unique("variant_values_unique").on(table.definitionId, table.label),
  }),
);

export const productStatus = mysqlEnum("product_status", ["draft", "active", "archived"]);
export const pricingModeEnum = mysqlEnum("pricing_mode", ["hour", "day", "week"]);
export const pricingKindEnum = mysqlEnum("pricing_kind", ["duration", "fixed"]);
export const stockKindEnum = mysqlEnum("stock_kind", ["returnable", "consumable", "untracked"]);
export const productDeliveryModeEnum = mysqlEnum("delivery_mode", [
  "inherit",
  "pickup_only",
  "delivery_only",
  "optional",
]);

export const products = mysqlTable(
  "products",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    categoryId: varchar("category_id", { length: 21 }),

    // Information
    name: varchar("name", { length: 255 }).notNull(),
    /**
     * URL segment of the storefront product page (`/product/vae-trekking`),
     * unique per store. Null on rows created before slugs existed; the
     * storefront then falls back to the id. Stable once set: a renamed
     * product keeps its URL.
     */
    slug: varchar("slug", { length: 80 }),
    description: text("description"),

    // Free-text context read by the storefront AI advisor (constraints,
    // ideal use cases, requirements). Never rendered on the storefront.
    aiContext: text("ai_context"),

    // Images (array of URLs)
    images: json("images").$type<string[]>().default([]),
    // Non-destructive transformation history for each logical product image.
    imageHistory: json("image_history").$type<ProductImageHistory[]>().default([]),

    // Pricing
    price: decimal("price", { precision: 10, scale: 2 }).notNull(),
    deposit: decimal("deposit", { precision: 10, scale: 2 }).default("0"),
    basePeriodMinutes: int("base_period_minutes"),

    promotion: json("promotion").$type<ProductPromotion>(),

    // Product pricing mode
    pricingMode: pricingModeEnum.notNull(),
    pricingKind: pricingKindEnum.notNull().default("duration"),
    stockKind: stockKindEnum.notNull().default("returnable"),

    // How this product is handed over; "inherit" follows the store's delivery
    // settings (@louez/utils delivery-availability.ts reads it).
    deliveryMode: productDeliveryModeEnum.notNull().default("inherit"),

    // Video URL (YouTube)
    videoUrl: text("video_url"),

    // Tax settings (product-specific)
    taxSettings: json("tax_settings").$type<ProductTaxSettings>(),

    // Pricing tier enforcement: when true, customers can only book
    // for the exact durations defined by pricing tiers (package pricing)
    enforceStrictTiers: boolean("enforce_strict_tiers").notNull().default(false),

    // Stock
    quantity: int("quantity").notNull().default(1),

    // Unit tracking: when true, individual units can be registered with identifiers
    // and assigned to reservations to track exactly which units are rented out
    trackUnits: boolean("track_units").notNull().default(false),

    // Booking attributes (advanced mode with trackUnits=true)
    // Example: [{ key: 'size', label: 'Size', position: 0 }, ...]
    bookingAttributeAxes: json("booking_attribute_axes").$type<BookingAttributeAxis[]>(),

    // Display order (for manual sorting)
    displayOrder: int("display_order").default(0),

    // Status
    status: productStatus.default("active"),

    // Metadata
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("products_store_idx").on(table.storeId),
    categoryIdx: index("products_category_idx").on(table.categoryId),
    statusIdx: index("products_status_idx").on(table.status),
    // Composite index for queries: WHERE store_id = ? AND status = ? ORDER BY name
    storeStatusNameIdx: index("products_store_status_name_idx").on(
      table.storeId,
      table.status,
      table.name,
    ),
    storeSlugIdx: unique("products_store_slug_idx").on(table.storeId, table.slug),
  }),
);

// ============================================================================
// Product Categories (Many-to-Many)
// ============================================================================

// Products can belong to several categories. `products.category_id` is kept in
// sync with the first (primary) category for backward compatibility with
// consumers that expect a single category (analytics, exports, related
// products, inspection templates).
export const productCategories = mysqlTable(
  "product_categories",
  {
    id: id(),
    productId: varchar("product_id", { length: 21 }).notNull(),
    categoryId: varchar("category_id", { length: 21 }).notNull(),
    position: int("position").default(0),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    productIdx: index("product_categories_product_idx").on(table.productId),
    categoryIdx: index("product_categories_category_idx").on(table.categoryId),
    uniqueProductCategory: unique("product_categories_unique").on(
      table.productId,
      table.categoryId,
    ),
  }),
);

// ============================================================================
// Product Pricing Tiers (Tiered/Progressive Pricing)
// ============================================================================

export const productPricingTiers = mysqlTable(
  "product_pricing_tiers",
  {
    id: id(),
    productId: varchar("product_id", { length: 21 }).notNull(),

    // Threshold
    minDuration: int("min_duration"),
    period: int("period"),

    // Discount
    discountPercent: decimal("discount_percent", { precision: 10, scale: 6 }),
    price: decimal("price", { precision: 10, scale: 2 }),

    // Display order
    displayOrder: int("display_order").default(0),

    // Metadata
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    productIdx: index("product_pricing_tiers_product_idx").on(table.productId),
    uniqueProductDuration: unique("product_pricing_tiers_unique").on(
      table.productId,
      table.minDuration,
    ),
    uniqueProductPeriod: unique("product_pricing_tiers_unique_period").on(
      table.productId,
      table.period,
    ),
  }),
);

// ============================================================================
// Product Seasonal Pricing
// ============================================================================

export const productSeasonalPricing = mysqlTable(
  "product_seasonal_pricing",
  {
    id: id(),
    productId: varchar("product_id", { length: 21 }).notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    price: decimal("price", { precision: 10, scale: 2 }).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    productIdx: index("product_seasonal_pricing_product_idx").on(table.productId),
    productDateIdx: index("product_seasonal_pricing_product_date_idx").on(
      table.productId,
      table.startDate,
      table.endDate,
    ),
  }),
);

export const productSeasonalPricingTiers = mysqlTable(
  "product_seasonal_pricing_tiers",
  {
    id: id(),
    seasonalPricingId: varchar("seasonal_pricing_id", { length: 21 }).notNull(),

    // Threshold (same structure as productPricingTiers)
    minDuration: int("min_duration"),
    period: int("period"),

    // Discount
    discountPercent: decimal("discount_percent", { precision: 10, scale: 6 }),
    price: decimal("price", { precision: 10, scale: 2 }),

    // Display order
    displayOrder: int("display_order").default(0),

    // Metadata
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    seasonalPricingIdx: index("seasonal_pricing_tiers_seasonal_idx").on(table.seasonalPricingId),
  }),
);

export const customerType = mysqlEnum("customer_type", ["individual", "business"]);

export const customers = mysqlTable(
  "customers",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),

    // Customer type (individual or business)
    customerType: customerType.default("individual").notNull(),

    // Identity
    email: varchar("email", { length: 255 }).notNull(),
    firstName: varchar("first_name", { length: 255 }).notNull(),
    lastName: varchar("last_name", { length: 255 }).notNull(),
    marketplaceUserId: varchar("marketplace_user_id", { length: 255 }),

    // Business info (only for business customers)
    companyName: varchar("company_name", { length: 255 }),
    companyNumber: varchar("company_number", { length: 64 }),
    companyNumberScheme: mysqlEnum("company_number_scheme", ["fr_siren", "be_bce"]),
    vatNumber: varchar("vat_number", { length: 64 }),

    // Contact
    phone: varchar("phone", { length: 50 }),
    address: text("address"),
    city: varchar("city", { length: 255 }),
    postalCode: varchar("postal_code", { length: 20 }),
    country: varchar("country", { length: 2 }).default("FR"),

    // Profile
    birthDate: date("birth_date", { mode: "string" }),
    // How the customer heard about the store, as declared by the merchant.
    acquisitionSource: mysqlEnum("acquisition_source", [
      "word_of_mouth",
      "search_engine",
      "social_media",
      "walk_in",
      "partner",
      "ads",
      "returning",
      "other",
    ]),
    acquisitionSourceDetail: varchar("acquisition_source_detail", { length: 255 }),
    // Where the record was created. Set by the code path, never by input.
    createdVia: mysqlEnum("created_via", [
      "dashboard",
      "storefront",
      "marketplace",
      "import",
      "api",
      "ai",
    ]),
    socialLinks: json("social_links").$type<CustomerSocialLinks>(),
    // The customer of a test reservation (packages/db test-reservations.ts):
    // kept out of counts, exports and the API. A real checkout with its e-mail
    // makes it a real customer.
    isTest: boolean("is_test").default(false).notNull(),

    // Internal notes
    notes: text("notes"),

    // Metadata
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    uniqueEmailPerStore: unique("customers_unique_email_per_store").on(table.storeId, table.email),
    storeIdx: index("customers_store_idx").on(table.storeId),
    storeCreatedIdx: index("customers_store_created_idx").on(table.storeId, table.createdAt),
    emailIdx: index("customers_email_idx").on(table.email),
    marketplaceUserIdx: index("customers_marketplace_user_idx").on(table.marketplaceUserId),
  }),
);

// ============================================================================
// Customer custom fields (store-level definitions, per-customer values)
// ============================================================================

export const customerFieldDefinitions = mysqlTable(
  "customer_field_definitions",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    // Stable identity: a template adopted twice resolves to the same row, and
    // values survive a relabel.
    key: varchar("key", { length: 64 }).notNull(),
    label: varchar("label", { length: 100 }).notNull(),
    type: mysqlEnum("field_type", [
      "text",
      "textarea",
      "number",
      "date",
      "select",
      "checkbox",
      "phone",
      "email",
      "url",
    ]).notNull(),
    // Known identifier format of a text field (validation + normalisation).
    format: varchar("format", { length: 32 }),
    options: json("options").$type<string[]>(),
    unit: varchar("unit", { length: 32 }),
    helpText: varchar("help_text", { length: 255 }),
    // No longer read or written: fields form one ordered list. Kept so no data is lost.
    section: varchar("section", { length: 100 }).notNull(),
    // One numeric space with the Louez fields' positions in stores.settings.customerFormLayout.
    position: int("position").notNull().default(0),
    // A whole form row, or half of one next to another field.
    width: mysqlEnum("width", ["full", "half"]).notNull().default("full"),
    appliesTo: mysqlEnum("applies_to", ["all", "individual", "business"]).notNull().default("all"),
    isRequired: boolean("is_required").notNull().default(false),
    isSensitive: boolean("is_sensitive").notNull().default(false),
    showOnContract: boolean("show_on_contract").notNull().default(false),
    isSearchable: boolean("is_searchable").notNull().default(false),
    showInList: boolean("show_in_list").notNull().default(false),
    // Template the field was adopted from, when any.
    templateKey: varchar("template_key", { length: 64 }),
    isActive: boolean("is_active").notNull().default(true),
    // Where a value lives: on the customer record, or per rented unit on the
    // reservation (reservation_item_details). Fixed at creation, like the type.
    scope: mysqlEnum("scope", ["customer", "item"]).notNull().default("customer"),
    // Whether the storefront checkout asks it: never means team only.
    collectMode: mysqlEnum("collect_mode", ["never", "optional", "required"])
      .notNull()
      .default("never"),
    // `products` limits the field to the targets in customer_field_targets.
    targetMode: mysqlEnum("target_mode", ["all", "products"]).notNull().default("all"),
    // The customer sees and updates it from their storefront account.
    customerEditable: boolean("customer_editable").notNull().default(false),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("customer_field_definitions_store_idx").on(table.storeId, table.position),
    uniqueStoreKey: unique("customer_field_definitions_store_key_unique").on(
      table.storeId,
      table.key,
    ),
  }),
);

export const customerFieldValues = mysqlTable(
  "customer_field_values",
  {
    id: id(),
    // Denormalised so a lookup by value is a store-scoped index seek.
    storeId: varchar("store_id", { length: 21 }).notNull(),
    customerId: varchar("customer_id", { length: 21 }).notNull(),
    definitionId: varchar("definition_id", { length: 21 }).notNull(),
    value: varchar("value", { length: 2000 }).notNull(),
    // Lowercased, punctuation stripped. Only set for searchable definitions.
    searchValue: varchar("search_value", { length: 191 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    uniqueCustomerDefinition: unique("customer_field_values_customer_definition_unique").on(
      table.customerId,
      table.definitionId,
    ),
    storeSearchIdx: index("customer_field_values_store_search_idx").on(
      table.storeId,
      table.searchValue,
    ),
    definitionIdx: index("customer_field_values_definition_idx").on(table.definitionId),
  }),
);

/**
 * Products and categories a definition is limited to when its target mode is
 * `products`. Rows are replaced as a whole, never updated.
 */
export const customerFieldTargets = mysqlTable(
  "customer_field_targets",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    definitionId: varchar("definition_id", { length: 21 }).notNull(),
    targetType: mysqlEnum("target_type", ["category", "product"]).notNull(),
    targetId: varchar("target_id", { length: 21 }).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    uniqueDefinitionTarget: unique("customer_field_targets_definition_target_unique").on(
      table.definitionId,
      table.targetType,
      table.targetId,
    ),
    storeIdx: index("customer_field_targets_store_idx").on(table.storeId),
    targetIdx: index("customer_field_targets_target_idx").on(table.targetId),
  }),
);

export const customerCommunicationPreferences = mysqlTable(
  "customer_communication_preferences",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    customerId: varchar("customer_id", { length: 21 }).notNull(),
    emailReminders: boolean("email_reminders").default(true).notNull(),
    smsReminders: boolean("sms_reminders").default(true).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    customerStoreUnique: unique("customer_communication_preferences_customer_store_unique").on(
      table.customerId,
      table.storeId,
    ),
  }),
);

export const customerSessions = mysqlTable("customer_sessions", {
  id: id(),
  customerId: varchar("customer_id", { length: 21 }).notNull(),
  token: varchar("token", { length: 255 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

export const verificationCodes = mysqlTable("verification_codes", {
  id: id(),
  email: varchar("email", { length: 255 }).notNull(),
  storeId: varchar("store_id", { length: 21 }).notNull(),
  code: varchar("code", { length: 6 }).notNull(),
  type: varchar("type", { length: 20 }).notNull(), // 'magic_link' | 'code' | 'instant_access'
  token: varchar("token", { length: 255 }), // For magic link and instant access
  reservationId: varchar("reservation_id", { length: 21 }), // For instant access links to specific reservation
  expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
  usedAt: timestamp("used_at", { mode: "date" }),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

export const reservationStatus = mysqlEnum("reservation_status", [
  "pending",
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
  "rejected",
  "quote",
  "declined",
]);

export const depositStatus = mysqlEnum("deposit_status", [
  "none", // No deposit required
  "pending", // Awaiting card to be saved
  "card_saved", // Card saved, hold not yet created
  "authorized", // Authorization hold active
  "captured", // Deposit captured (damage/loss)
  "released", // Authorization released
  "failed", // Authorization failed
]);

// Where the customer accepted the contract: in the checkout, on the payment page, from
// their account, or through a signing link the store gave them (with a drawn signature).
// `in_store` (drawn on the store's own dashboard) has no writer left: older signatures keep it.
export const CONTRACT_SIGNATURE_METHODS = [
  "checkout",
  "payment_page",
  "account",
  "in_store",
  "signing_link",
] as const;
export type ContractSignatureMethod = (typeof CONTRACT_SIGNATURE_METHODS)[number];

/**
 * The terms a contract signature recorded before terms were fingerprinted
 * stood on, as migration 0142 read them from the reservation: its period
 * (as stored, `YYYY-MM-DD HH:MM:SS`), currency, amounts, delivery and
 * return, lines and the customer's name and address. A change of any of them
 * since makes that signature outdated (packages/api services/contract-terms.ts).
 */
export interface LegacySignedTerms {
  start: string;
  end: string;
  currency: string | null;
  amounts: Record<
    | "subtotal"
    | "deposit"
    | "total"
    | "deliveryFee"
    | "discount"
    | "subtotalExclTax"
    | "tax"
    | "taxRate"
    | "insurance",
    string | null
  >;
  outbound: {
    method: string;
    address: string | null;
    city: string | null;
    postalCode: string | null;
  };
  return: {
    method: string;
    address: string | null;
    city: string | null;
    postalCode: string | null;
  };
  items: Array<{ id: string; quantity: number; unitPrice: string; totalPrice: string }>;
  customer: {
    firstName: string | null;
    lastName: string | null;
    address: string | null;
    city: string | null;
    postalCode: string | null;
  };
}

export const reservations = mysqlTable(
  "reservations",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    customerId: varchar("customer_id", { length: 21 }).notNull(),

    locale: varchar("locale", { length: 10 }),

    // Reservation number (auto-incremented per store)
    number: varchar("number", { length: 50 }).notNull(),

    // Status
    status: reservationStatus.default("pending").notNull(),

    // Dates
    startDate: timestamp("start_date", { mode: "date" }).notNull(),
    endDate: timestamp("end_date", { mode: "date" }).notNull(),
    // Unbilled evening pickup: the pickup day is not billed, the rental is
    // billed by calendar days from the day after pickup through the return
    // day (@louez/utils resolveBilledWindow). Only the price reads it; the
    // stock keeps the dates above. Decided at creation, from the store's rule
    // or the merchant's choice; only the merchant's edit changes it.
    pickupDayUnbilled: boolean("pickup_day_unbilled").default(false).notNull(),
    // The store's late fee rule when the reservation was created. Null: a late
    // return costs nothing (every reservation older than the column).
    lateFeeRule: json("late_fee_rule").$type<LateFeeRule>(),

    // Amounts
    subtotalAmount: decimal("subtotal_amount", {
      precision: 10,
      scale: 2,
    }).notNull(),
    depositAmount: decimal("deposit_amount", {
      precision: 10,
      scale: 2,
    }).notNull(),
    totalAmount: decimal("total_amount", { precision: 10, scale: 2 }).notNull(),

    // Tax amounts
    subtotalExclTax: decimal("subtotal_excl_tax", { precision: 10, scale: 2 }),
    taxAmount: decimal("tax_amount", { precision: 10, scale: 2 }),
    taxRate: decimal("tax_rate", { precision: 5, scale: 2 }),
    // How the reservation's prices were entered: tax included (`inclusive`) or
    // added on top (`exclusive`); with taxes off, `inclusive` (the engine's
    // own default). Null: not recorded (a reservation created before 0107).
    taxDisplayMode: mysqlEnum("tax_display_mode", ["inclusive", "exclusive"]),

    // The customer's acceptance of the contract: at checkout, on the payment page, from
    // their account, or in store on the renter's device. Never set by a status change.
    signedAt: timestamp("signed_at", { mode: "date" }),
    signatureIp: varchar("signature_ip", { length: 50 }),
    signatureMethod: varchar("signature_method", { length: 20 }).$type<ContractSignatureMethod>(),
    // The fingerprint of the contract terms that signature covered (packages/api
    // services/contract-terms.ts): set with every signature, so a change of the terms
    // after it asks for a new version. Null on signatures older than the column.
    signedTermsHash: varchar("signed_terms_hash", { length: 64 }),
    // For such an older signature, the terms it stood on (LegacySignedTerms);
    // null once the customer signs again.
    legacySignedTerms: json("legacy_signed_terms").$type<LegacySignedTerms>(),
    // The contract's number, given once (document_sequences) and printed on
    // every version of it.
    contractNumber: varchar("contract_number", { length: 50 }),
    // When the contract became final, on confirmation or payment. Not a customer signature.
    contractValidatedAt: timestamp("contract_validated_at", { mode: "date" }),

    // Deposit (caution) management
    depositStatus: depositStatus.default("pending"),
    depositPaymentIntentId: varchar("deposit_payment_intent_id", {
      length: 255,
    }),
    depositAuthorizationExpiresAt: timestamp("deposit_authorization_expires_at", { mode: "date" }),
    stripeCustomerId: varchar("stripe_customer_id", { length: 255 }),
    stripePaymentMethodId: varchar("stripe_payment_method_id", { length: 255 }),

    // Tracking
    pickedUpAt: timestamp("picked_up_at", { mode: "date" }),
    returnedAt: timestamp("returned_at", { mode: "date" }),
    // Marked ready for pickup by the team, and by whom (a user id). Cleared
    // when its lines, units, dates or required details change before pickup;
    // kept as is once picked up, and when the store turns preparation off.
    preparedAt: timestamp("prepared_at", { mode: "date" }),
    preparedBy: varchar("prepared_by", { length: 21 }),
    // Counts the changes of the required details a preparation covers (the
    // customer's required fields, the rented units' required details), made
    // before pickup, whether it is prepared or not. The preparation token
    // holds it, so a mark read before such a change is refused.
    detailsRevision: int("details_revision").notNull().default(0),
    // First time the reservation entered a billable status (confirmed, ongoing, completed).
    billableAt: timestamp("billable_at", { mode: "date" }),
    // When a billable reservation was cancelled. Null while it stays billable.
    withdrawnAt: timestamp("withdrawn_at", { mode: "date" }),
    // The last write of its dates or its status (null before 0095: read the
    // creation). The inbox dates a late pickup or return with it, so a note
    // or a payment does not bring an acknowledged one back.
    scheduleChangedAt: timestamp("schedule_changed_at", { mode: "date" }),
    // The reservation's currency, frozen at creation (billing contract Q4). Null for
    // rows created before it existed; readers fall back to the store's currency.
    currency: varchar("currency", { length: 3 }),
    // The time zone its days are counted in, for its price and its billed
    // period: the store's when it was booked, or when its dates last changed.
    // A store that changes its time zone never changes a price. Null for rows
    // created before 0139 while the store kept its zone; readers fall back to
    // the store's (packages/api services/store-timezone.ts).
    pricingTimezone: varchar("pricing_timezone", { length: 64 }),

    // Notes
    customerNotes: text("customer_notes"),
    internalNotes: text("internal_notes"),

    // Delivery — leg-based model (outbound = receive equipment, return = give back)
    outboundMethod: varchar("outbound_method", { length: 20 }).notNull().default("store"), // 'store' | 'address'
    returnMethod: varchar("return_method", { length: 20 }).notNull().default("store"), // 'store' | 'address'
    deliveryOption: varchar("delivery_option", { length: 20 }).default("pickup"), // Legacy: 'pickup' | 'delivery' — kept for backward compat
    deliveryAddress: text("delivery_address"), // Outbound leg address (when outboundMethod = 'address')
    deliveryCity: varchar("delivery_city", { length: 255 }),
    deliveryPostalCode: varchar("delivery_postal_code", { length: 20 }),
    deliveryCountry: varchar("delivery_country", { length: 2 }),
    deliveryLatitude: decimal("delivery_latitude", { precision: 10, scale: 7 }),
    deliveryLongitude: decimal("delivery_longitude", {
      precision: 10,
      scale: 7,
    }),
    // Measured to the metre, like the return leg's.
    deliveryDistanceKm: decimal("delivery_distance_km", { precision: 9, scale: 3 }),
    // Both legs' fee together.
    deliveryFee: decimal("delivery_fee", { precision: 10, scale: 2 }).default("0"),
    // The store set the fee by hand: no calculation replaces it while a leg
    // goes to an address. False: the store's rates gave it.
    deliveryFeeManual: boolean("delivery_fee_manual").notNull().default(false),

    // Return leg address (when returnMethod = 'address')
    returnAddress: text("return_address"),
    returnCity: varchar("return_city", { length: 255 }),
    returnPostalCode: varchar("return_postal_code", { length: 20 }),
    returnCountry: varchar("return_country", { length: 2 }),
    returnLatitude: decimal("return_latitude", { precision: 10, scale: 7 }),
    returnLongitude: decimal("return_longitude", { precision: 10, scale: 7 }),
    returnDistanceKm: decimal("return_distance_km", { precision: 9, scale: 3 }),
    // The unit both distances were priced in. The columns above stay in km,
    // whatever the unit: `distanceInUnit` gives back the distance priced.
    deliveryDistanceUnit: mysqlEnum("delivery_distance_unit", ["km", "mi"]).notNull().default("km"),

    // Store pickup/return location snapshots. Null id means the store primary location.
    pickupLocationId: varchar("pickup_location_id", { length: 21 }),
    returnLocationId: varchar("return_location_id", { length: 21 }),
    pickupLocationSnapshot: json("pickup_location_snapshot").$type<ReservationLocationSnapshot>(),
    returnLocationSnapshot: json("return_location_snapshot").$type<ReservationLocationSnapshot>(),

    // Billing identity at booking time (individual or business + company
    // identifiers). Null only on rows older than the column; readers fall back
    // to the customer profile through resolveReservationBilling.
    billingSnapshot: json("billing_snapshot").$type<ReservationBillingSnapshot>(),

    // Promo code
    promoCodeId: varchar("promo_code_id", { length: 21 }),
    discountAmount: decimal("discount_amount", {
      precision: 10,
      scale: 2,
    }).default("0"),
    promoCodeSnapshot: json("promo_code_snapshot").$type<PromoCodeSnapshot>(),

    // Source
    source: varchar("source", { length: 20 }).default("online"),
    // Where the booking came from, apart from how it was made (`source`):
    // "marketplace" when the renter came from reeent, through its Booking API
    // or a storefront visit carrying its channel. Null otherwise and on rows
    // older than the column. It changes no fee: those read `source`.
    salesChannel: varchar("sales_channel", { length: 20 }),

    // A test reservation: the store owner's rehearsal of the customer journey
    // (packages/db test-reservations.ts). It holds no stock, is never billed, and
    // stays out of every count, export, calendar, API and message to a customer.
    isTest: boolean("is_test").default(false).notNull(),
    // The store's id on its one test reservation, null on every other row: the
    // unique index below allows a single test reservation per store.
    testStoreId: varchar("test_store_id", { length: 21 }).generatedAlwaysAs(
      sql`(case when \`is_test\` then \`store_id\` else null end)`,
      { mode: "virtual" },
    ),

    // When the store archived it: a closed reservation taken out of the daily
    // list and the planning, with its status, amounts, payments and documents
    // as they were. Null while it is not archived (packages/api
    // services/reservation-archive.ts).
    archivedAt: timestamp("archived_at", { mode: "date" }),

    // Tulip insurance contract
    tulipInsuranceOptIn: boolean("tulip_insurance_opt_in"),
    tulipInsuranceAmount: decimal("tulip_insurance_amount", {
      precision: 10,
      scale: 2,
    }),
    tulipContractId: varchar("tulip_contract_id", { length: 50 }),
    tulipContractStatus: varchar("tulip_contract_status", { length: 20 }),

    // Metadata
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("reservations_store_idx").on(table.storeId),
    // The store's open reservations by status: the inbox's requests and late
    // pickups and returns, read every few minutes by polling agents.
    storeStatusEndIdx: index("reservations_store_status_end_idx").on(
      table.storeId,
      table.status,
      table.endDate,
    ),
    customerIdx: index("reservations_customer_idx").on(table.customerId),
    statusIdx: index("reservations_status_idx").on(table.status),
    dateIdx: index("reservations_date_idx").on(table.startDate, table.endDate),
    billableAtIdx: index("reservations_billable_at_idx").on(table.billableAt),
    // The store's reservations in or out of its archive.
    storeArchivedIdx: index("reservations_store_archived_idx").on(table.storeId, table.archivedAt),
    oneTestPerStore: unique("reservations_one_test_per_store").on(table.testStoreId),
  }),
);

export const marketplaceBookingAttempts = mysqlTable(
  "marketplace_booking_attempts",
  {
    id: id(),
    bookingAttemptId: varchar("booking_attempt_id", { length: 36 }).notNull().unique(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    quoteTokenHash: varchar("quote_token_hash", { length: 64 }).notNull(),
    holdId: varchar("hold_id", { length: 21 }),
    reservationId: varchar("reservation_id", { length: 21 }),
    status: varchar("status", { length: 32 }).default("creating_hold").notNull(),
    expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("marketplace_booking_attempts_store_idx").on(table.storeId),
    reservationIdx: unique("marketplace_booking_attempts_reservation_idx").on(table.reservationId),
    holdIdx: unique("marketplace_booking_attempts_hold_idx").on(table.holdId),
    expiresAtIdx: index("marketplace_booking_attempts_expires_at_idx").on(table.expiresAt),
    updatedAtIdIdx: index("marketplace_booking_attempts_updated_at_id_idx").on(
      table.updatedAt,
      table.id,
    ),
  }),
);

export type MarketplaceBookingAttempt = typeof marketplaceBookingAttempts.$inferSelect;
export type NewMarketplaceBookingAttempt = typeof marketplaceBookingAttempts.$inferInsert;

// ============================================================================
// Product Tulip Mapping
// ============================================================================

export const productsTulip = mysqlTable(
  "products_tulip",
  {
    id: id(),
    productId: varchar("product_id", { length: 21 })
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    tulipProductId: varchar("tulip_product_id", { length: 50 }).notNull(),
  },
  (table) => ({
    productIdx: unique("products_tulip_product_idx").on(table.productId),
    tulipProductIdx: index("products_tulip_tulip_product_idx").on(table.tulipProductId),
  }),
);

export const reservationItems = mysqlTable(
  "reservation_items",
  {
    id: id(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    productId: varchar("product_id", { length: 21 }), // Nullable for custom items

    // Flag for custom items (not from catalog)
    isCustomItem: boolean("is_custom_item").default(false).notNull(),

    // Quantity and price at reservation time
    quantity: int("quantity").notNull(),
    consumedQuantity: int("consumed_quantity").notNull().default(0),
    unitPrice: decimal("unit_price", { precision: 10, scale: 2 }).notNull(),
    depositPerUnit: decimal("deposit_per_unit", {
      precision: 10,
      scale: 2,
    }).notNull(),
    totalPrice: decimal("total_price", { precision: 10, scale: 2 }).notNull(),

    // Tax fields per item
    taxRate: decimal("tax_rate", { precision: 5, scale: 2 }),
    taxAmount: decimal("tax_amount", { precision: 10, scale: 2 }),
    priceExclTax: decimal("price_excl_tax", { precision: 10, scale: 2 }),
    totalExclTax: decimal("total_excl_tax", { precision: 10, scale: 2 }),
    // Outside the tax by rule (insurance), whatever the store's settings; a
    // product line is not. Null: not recorded (a line written before 0107).
    taxExempt: boolean("tax_exempt"),

    // Covered by the reservation's Tulip contract, line by line (a manual
    // reservation insures the lines its team chose). Null: not recorded (a
    // line written before 0129, or from the storefront), which follows the
    // reservation's opt-in: every insurable line, as before.
    tulipInsured: boolean("tulip_insured"),

    // Pricing breakdown for audit trail (tiered pricing details)
    pricingBreakdown: json("pricing_breakdown").$type<PricingBreakdown>(),

    // Product snapshot (for history) - also used for custom item name/description
    productSnapshot: json("product_snapshot").$type<ProductSnapshot>().notNull(),

    // Resolved combination key and selected attributes for tracked-unit products.
    // Null for non-tracked products and custom items.
    combinationKey: varchar("combination_key", { length: 255 }),
    selectedAttributes: json("selected_attributes").$type<UnitAttributes>(),

    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    reservationIdx: index("reservation_items_reservation_idx").on(table.reservationId),
    productCombinationIdx: index("reservation_items_product_combination_idx").on(
      table.productId,
      table.combinationKey,
    ),
  }),
);

export const paymentType = mysqlEnum("payment_type", [
  "rental",
  "deposit",
  "deposit_hold", // Authorization hold (empreinte)
  "deposit_capture", // Partial/full capture from hold
  "deposit_return",
  "damage",
  "adjustment", // Price adjustment (positive or negative)
  "late_fee", // Money received for a late return (reservation_late_fees holds what is owed)
]);

export const paymentMethod = mysqlEnum("payment_method", [
  "stripe",
  "cash",
  "card",
  "transfer",
  "check",
  "other",
]);

export const paymentStatus = mysqlEnum("payment_status", [
  "pending",
  "authorized", // For deposit holds (requires_capture)
  "completed",
  "failed",
  "cancelled", // Authorization cancelled (released)
  "refunded",
]);

export const payments = mysqlTable(
  "payments",
  {
    id: id(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),

    // Amount
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),

    // Type and method
    type: paymentType.notNull(),
    method: paymentMethod.notNull(),
    status: paymentStatus.default("pending").notNull(),

    // Stripe (if online payment)
    stripePaymentIntentId: varchar("stripe_payment_intent_id", { length: 255 }),
    stripeChargeId: varchar("stripe_charge_id", { length: 255 }),
    stripeCheckoutSessionId: varchar("stripe_checkout_session_id", {
      length: 255,
    }),
    stripeRefundId: varchar("stripe_refund_id", { length: 255 }),
    refundOfPaymentId: varchar("refund_of_payment_id", { length: 21 }),
    // On a late_fee row paid out of the deposit: the deposit, or the capture of a
    // card hold, it is kept from. No new money came in. Null on every other row.
    retainedFromPaymentId: varchar("retained_from_payment_id", { length: 21 }),
    // On a deposit_capture that took late fees with something else: that rest, which
    // the store keeps for damage or loss. Null on every other row: a capture that says
    // nothing of it is still the customer's to get back, unless damages are recorded.
    keptAmount: decimal("kept_amount", { precision: 10, scale: 2 }),
    // On a deposit_hold being captured: the late fees that capture takes, no longer to
    // collect any other way, until when. Null once the capture is recorded or refused.
    lateFeeReserved: decimal("late_fee_reserved", { precision: 10, scale: 2 }),
    lateFeeReservedUntil: timestamp("late_fee_reserved_until", { mode: "date" }),
    // What that capture takes in all, and the request that makes it: a random value of
    // its own, null once it ended without knowing whether Stripe captured. Only the same
    // capture may then take the reservation up; no other touches a hold being captured.
    lateFeeCaptureTotal: decimal("late_fee_capture_total", { precision: 10, scale: 2 }),
    lateFeeCaptureAttempt: varchar("late_fee_capture_attempt", { length: 21 }),
    stripePaymentMethodId: varchar("stripe_payment_method_id", { length: 255 }),

    // Billing facts (billing contract Q3, Q5, Q7, Q36). Written when the payment is
    // created and never changed: the amount column is netted by refunds, these are not.
    grossMinor: bigint("gross_minor", { mode: "number" }),
    insuranceShareMinor: bigint("insurance_share_minor", { mode: "number" }),
    origin: mysqlEnum("origin", [
      "checkout",
      "customer_session",
      "payment_request",
      "extension",
      "deposit",
      "manual",
    ]),
    paymentRequestId: varchar("payment_request_id", { length: 21 }),
    stripeAccountId: varchar("stripe_account_id", { length: 255 }),
    // What Louez asked Stripe to take at source (fee metadata v4, or v3 for older
    // sessions). The billing service reads the real fee from Stripe.
    appFeeTotalMinor: bigint("app_fee_total_minor", { mode: "number" }),
    appFeeReservationMinor: bigint("app_fee_reservation_minor", { mode: "number" }),
    appFeeMarketplaceMinor: bigint("app_fee_marketplace_minor", { mode: "number" }),
    appFeeBaseMinor: bigint("app_fee_base_minor", { mode: "number" }),
    appFeePolicyScope: mysqlEnum("app_fee_policy_scope", [
      "store",
      "default",
      "fail_closed",
      "legacy",
    ]),
    appFeePolicyVersion: int("app_fee_policy_version"),
    appFeeMetadataVersion: int("app_fee_metadata_version"),

    // Authorization hold (empreinte)
    // Until when the provider keeps this authorization, as the provider states it; null
    // when it states none. It means nothing else.
    authorizationExpiresAt: timestamp("authorization_expires_at", {
      mode: "date",
    }),
    capturedAmount: decimal("captured_amount", { precision: 10, scale: 2 }),
    // A deposit hold Louez decided against (the reservation holds another) while the
    // provider still keeps it: when that was decided. Null once the provider confirmed
    // its cancellation or its capture, and on every other row.
    releaseOwedAt: timestamp("release_owed_at", { mode: "date" }),
    // A deposit hold the store asked for: when the request that creates its
    // authorization was last sent to the provider. Null when none was sent.
    providerRequestedAt: timestamp("provider_requested_at", { mode: "date" }),
    // A request of Louez is settling that attempt with the provider until then, on the
    // database's clock. Null when none is.
    claimedUntil: timestamp("claimed_until", { mode: "date" }),
    // The request that holds that claim: a random value it wrote when it claimed the
    // attempt, which no other request writes. Null when no request holds it.
    claimToken: varchar("claim_token", { length: 21 }),
    // A deposit hold the store asked for: the provider's customer the request was sent
    // with, so the attempt can still be looked up once the card is detached. Null on
    // every other row, and on attempts claimed before the column.
    stripeCustomerId: varchar("stripe_customer_id", { length: 255 }),
    // A rental row's Checkout Session: when Louez learnt from Stripe that the session
    // can no longer be paid (its `checkout.session.expired`, a read that said
    // `expired`, or an expire Stripe accepted). Null while that is not known, on rows
    // that name no session, and on rows written before the column.
    sessionSettledAt: timestamp("session_settled_at", { mode: "date" }),

    // Currency (for multi-currency support)
    currency: varchar("currency", { length: 3 }).default("EUR"),

    // Notes
    notes: text("notes"),

    // Metadata
    paidAt: timestamp("paid_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    reservationIdx: index("payments_reservation_idx").on(table.reservationId),
    stripeCheckoutSessionUnique: unique("payments_reservation_checkout_session_unique").on(
      table.reservationId,
      table.stripeCheckoutSessionId,
    ),
    refundOfPaymentIdx: index("payments_refund_of_payment_idx").on(table.refundOfPaymentId),
    paymentIntentIdx: index("payments_payment_intent_idx").on(table.stripePaymentIntentId),
    // The pass over abandoned checkouts: the rows not settled, by their age.
    sessionSettledCreatedIdx: index("payments_session_settled_created_idx").on(
      table.sessionSettledAt,
      table.createdAt,
    ),
  }),
);

/**
 * A refund of an online payment, asked of Stripe (apps/web
 * lib/reservations/stripe-refund.ts). Written before Stripe is called, in the
 * transaction that checks what the payment can still give back; its id is the
 * refund's idempotency key and travels in the refund's metadata. `requested` while it
 * may be sent, `unresolved` once its key can no longer be, until Stripe's account of
 * the charge settles it, whoever hears it first: the request, the outbox or the
 * Connect webhook. `pending` once Stripe made the refund and states it pending (or
 * awaiting an action): its refund row is written, as Stripe counts the refund, and the
 * money has not reached the customer yet. `requested` and `unresolved` hold back its
 * amount; a `pending` one is counted through its row.
 * Kept apart from `payments`, which holds money that moved: the refund row it leads to
 * is `refund_payment_id`.
 */
export const paymentRefundOperations = mysqlTable(
  "payment_refund_operations",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    // The payment it gives money back from, and where that payment was taken: the
    // account and the charge its row names, never the store's account of today.
    paymentId: varchar("payment_id", { length: 21 }).notNull(),
    stripeAccountId: varchar("stripe_account_id", { length: 255 }).notNull(),
    stripeChargeId: varchar("stripe_charge_id", { length: 255 }).notNull(),
    // In the charge's own currency, minor units, upper case.
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    // What the refund row will be: a deposit's money goes back as a deposit return.
    refundType: mysqlEnum("refund_type", ["rental", "deposit_return"]).notNull(),
    // Stripe's reason for the refund.
    reason: mysqlEnum("reason", ["requested_by_customer", "duplicate", "fraudulent"]).notNull(),
    notes: text("notes"),
    status: mysqlEnum("status", ["requested", "unresolved", "pending", "succeeded", "failed"])
      .default("requested")
      .notNull(),
    // Why it failed: Stripe's code, or Louez's when Stripe never made the refund.
    failureCode: varchar("failure_code", { length: 64 }),
    failureMessage: text("failure_message"),
    // The refund Stripe made for it, and the `payments` row that records it.
    stripeRefundId: varchar("stripe_refund_id", { length: 255 }),
    refundPaymentId: varchar("refund_payment_id", { length: 21 }),
    // The approval a person gave for it: one approval gives one refund at most.
    approvalId: varchar("approval_id", { length: 21 }),
    // Who asked: a user, or an API key or agent credential.
    requestedByUserId: varchar("requested_by_user_id", { length: 21 }),
    requestedByCredentialId: varchar("requested_by_credential_id", { length: 64 }),
    // When the request was last sent to Stripe. Null while it never was.
    providerRequestedAt: timestamp("provider_requested_at", { mode: "date" }),
    // No attempt reaches Stripe for it before then, on the database's clock: a sender
    // holds it under the random token it wrote, or, with no token, the last attempt left
    // it open and the next waits (apps/web lib/reservations/stripe-refund.ts). Null when
    // an attempt may be made now.
    claimedUntil: timestamp("claimed_until", { mode: "date" }),
    claimToken: varchar("claim_token", { length: 21 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    // What a payment still has in flight.
    paymentStatusIdx: index("payment_refund_operations_payment_status_idx").on(
      table.paymentId,
      table.status,
    ),
    // The scheduled pass and the inbox: the operations still open, oldest first.
    statusCreatedIdx: index("payment_refund_operations_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
    stripeRefundUnique: unique("payment_refund_operations_stripe_refund_unique").on(
      table.stripeRefundId,
    ),
    approvalUnique: unique("payment_refund_operations_approval_unique").on(table.approvalId),
  }),
);

// ============================================================================
// Billing sync (M1). Louez's side of the contract with the private billing service
// (louez-billing docs/api). Written only in cloud mode with BILLING_SERVICE_URL set.
// ============================================================================

/** Payment disputes Stripe reported on a store's connected account (contract Q15). */
export const paymentDisputes = mysqlTable(
  "payment_disputes",
  {
    // The Stripe dispute id.
    id: varchar("id", { length: 255 }).primaryKey(),
    paymentId: varchar("payment_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    // Mapped from Stripe: needs_response and under_review are open.
    status: mysqlEnum("status", ["open", "won", "lost"]).notNull(),
    stripeStatus: varchar("stripe_status", { length: 32 }).notNull(),
    // When Stripe withdrew the funds. Null for inquiries, which are never sent.
    openedAt: timestamp("opened_at", { mode: "date" }),
    closedAt: timestamp("closed_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    paymentIdx: index("payment_disputes_payment_idx").on(table.paymentId),
    reservationIdx: index("payment_disputes_reservation_idx").on(table.reservationId),
  }),
);

/**
 * One row per aggregate the billing service holds a snapshot of. A mark bumps
 * `version` and makes the row pending; the relay sends the snapshot (contract §5).
 */
export const billingSyncQueue = mysqlTable(
  "billing_sync_queue",
  {
    aggregateType: mysqlEnum("aggregate_type", [
      "store",
      "reservation",
      "legacy_store",
      "legacy_month",
    ]).notNull(),
    // A store or reservation id, or `{storeId}:{YYYY-MM}` for legacy_month.
    aggregateId: varchar("aggregate_id", { length: 40 }).notNull(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    version: int("version", { unsigned: true }).default(1).notNull(),
    // The last version the service acknowledged, reported in manifests (Q23).
    deliveredVersion: int("delivered_version", { unsigned: true }).default(0).notNull(),
    // SHA-256 of the canonical data last sent. A forced mark clears it.
    sentHash: varchar("sent_hash", { length: 64 }),
    // The closing snapshot written during account deletion (PR c).
    finalPayload: json("final_payload"),
    status: mysqlEnum("status", ["pending", "synced", "dead"]).default("pending").notNull(),
    attemptCount: int("attempt_count", { unsigned: true }).default(0).notNull(),
    failingSince: timestamp("failing_since", { mode: "date", fsp: 3 }),
    nextAttemptAt: timestamp("next_attempt_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
    lastError: varchar("last_error", { length: 1000 }),
    markedAt: timestamp("marked_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.aggregateType, table.aggregateId] }),
    dueIdx: index("billing_sync_queue_due_idx").on(table.status, table.nextAttemptAt),
    storeIdx: index("billing_sync_queue_store_idx").on(table.storeId, table.status),
  }),
);

/** One row (id 1): the relay's and the heartbeat's own state. */
export const billingSyncState = mysqlTable("billing_sync_state", {
  id: int("id").primaryKey(),
  lastRelayOkAt: timestamp("last_relay_ok_at", { mode: "date", fsp: 3 }),
  consecutiveFailures: int("consecutive_failures").default(0).notNull(),
  // Runs in a row that failed with a 5xx or a timeout while /health answered 200.
  serverErrorRuns: int("server_error_runs").default(0).notNull(),
  singleEventMode: boolean("single_event_mode").default(false).notNull(),
  retryAfterUntil: timestamp("retry_after_until", { mode: "date", fsp: 3 }),
  lastHeartbeatOkAt: timestamp("last_heartbeat_ok_at", { mode: "date", fsp: 3 }),
  policiesEtag: varchar("policies_etag", { length: 64 }),
  lastPolicyPullAt: timestamp("last_policy_pull_at", { mode: "date", fsp: 3 }),
  lastSweepAt: timestamp("last_sweep_at", { mode: "date", fsp: 3 }),
  // Set by `pnpm billing:gross-backfill --apply` once it has filled gross_minor of the
  // older payments. While it is null, the heartbeat sends completedPaymentsWithoutGross
  // as null (Q7).
  grossBackfilledAt: timestamp("gross_backfilled_at", { mode: "date", fsp: 3 }),
  // Resync request ids of the last heartbeat response, listed as handled next time.
  pendingRequestIds: json("pending_request_ids").$type<string[]>(),
  // Alert kind → last time a Discord message was sent for it.
  alerts: json("alerts").$type<Record<string, string>>(),
  lastError: varchar("last_error", { length: 1000 }),
  updatedAt: timestamp("updated_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
});

/** Resync requests Louez handled, kept 7 days so a repeat is not marked again. */
export const billingSyncHandledRequests = mysqlTable("billing_sync_handled_requests", {
  requestId: varchar("request_id", { length: 64 }).primaryKey(),
  handledAt: timestamp("handled_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
});

/** Manifests Louez owes the service, per store and period (contract §7.3). */
export const billingSyncManifests = mysqlTable(
  "billing_sync_manifests",
  {
    storeId: varchar("store_id", { length: 21 }).notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    requestedAt: timestamp("requested_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
    sentAt: timestamp("sent_at", { mode: "date", fsp: 3 }),
    answeredAt: timestamp("answered_at", { mode: "date", fsp: 3 }),
    status: varchar("status", { length: 16 }),
    lastError: varchar("last_error", { length: 1000 }),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.storeId, table.period] }),
  }),
);

/** Every policy version received from the service, append-only (contract §8.1). */
export const billingPolicies = mysqlTable(
  "billing_policies",
  {
    // A store id or `*` for the default policy of new stores.
    storeId: varchar("store_id", { length: 32 }).notNull(),
    version: int("version", { unsigned: true }).notNull(),
    effectiveFrom: timestamp("effective_from", { mode: "date", fsp: 3 }).notNull(),
    body: json("body").notNull(),
    receivedAt: timestamp("received_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.storeId, table.version] }),
  }),
);

// A contract or an invoice; a departure or a return inspection's report once signed.
export const DOCUMENT_TYPES = [
  "contract",
  "invoice",
  "departure_inspection",
  "return_inspection",
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export const documentType = mysqlEnum("document_type", DOCUMENT_TYPES);

// The documents a customer signs: the contract, and each inspection's report.
export const SIGNED_DOCUMENT_TYPES = [
  "contract",
  "departure_inspection",
  "return_inspection",
] as const satisfies readonly DocumentType[];
export type SignedDocumentType = (typeof SIGNED_DOCUMENT_TYPES)[number];

/** An inspection's signature from before signed reports were kept, as its reopening set it aside. */
export interface LegacyInspectionSignature {
  /** The version it was: the report's next signature is the one after. */
  version: number;
  /** ISO 8601. */
  signedAt: string;
  signatureIp: string | null;
  /** The drawn signature, a PNG data URL. */
  image: string;
}

// ============================================================================
// Reservation Activity Log (Audit Trail)
// ============================================================================

export const activityType = mysqlEnum("activity_type", [
  "created",
  "confirmed",
  "rejected",
  "cancelled",
  "picked_up",
  "returned",
  "note_updated",
  "payment_added",
  "payment_updated",
  "payment_received", // Online payment received via Stripe
  "payment_initiated", // Customer started online payment (checkout session created)
  "payment_failed", // Online payment failed
  "payment_expired", // Checkout session expired (customer didn't complete payment)
  "deposit_authorized", // Authorization hold created
  "deposit_captured", // Deposit captured (damage/loss)
  "deposit_released", // Authorization released
  "deposit_failed", // Authorization failed
  "access_link_sent", // Instant access link sent to customer
  "modified", // Reservation modified (dates, items, prices)
  // Inspection events
  "inspection_departure_started", // Departure inspection initiated
  "inspection_departure_completed", // Departure inspection completed
  "inspection_return_started", // Return inspection initiated
  "inspection_return_completed", // Return inspection completed
  "inspection_damage_detected", // Damage found during inspection
  "inspection_signed", // Customer signed the inspection
  "quote_accepted", // Customer accepted a quote
  "quote_declined", // Customer declined a quote
  "contract_signed", // Customer accepted the rental contract
  "archived", // The store archived the closed reservation
  "restored", // The store took it out of the archive
  "partial_return", // Part of the items given back during the rental
  "partial_return_cancelled", // A partial return undone by the store
  "prepared", // Marked ready for pickup by the team
  "preparation_cleared", // No longer marked prepared: unmarked, or reset by a change (metadata.reason)
  "inspection_reopened", // A completed or signed inspection reopened to correct (metadata.unkeptVersion)
  "late_fee_applied", // A late return charged its fees, as computed or as the store typed them
  "late_fee_adjusted", // The store changed them after the return
  "late_fee_waived", // The store cancelled them, at the return or after it (metadata.reason)
]);

export const reservationActivity = mysqlTable(
  "reservation_activity",
  {
    id: id(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    userId: varchar("user_id", { length: 21 }), // null for system actions or customer actions
    activityType: activityType.notNull(),

    // Additional context
    description: text("description"), // e.g., rejection reason
    metadata: json("metadata").$type<Record<string, unknown>>(), // For additional structured data

    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    reservationIdx: index("reservation_activity_reservation_idx").on(table.reservationId),
    userIdx: index("reservation_activity_user_idx").on(table.userId),
  }),
);

// A signature drawn before Louez kept signed versions, kept apart so reservation lists
// never load the image. No writer left: a signature drawn since is in the PDF signed.
export const reservationContractSignatures = mysqlTable("reservation_contract_signatures", {
  id: id(),
  reservationId: varchar("reservation_id", { length: 21 }).notNull().unique(),
  signerName: varchar("signer_name", { length: 255 }).notNull(),
  image: longtext("image").notNull(), // PNG data URL
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

export const documents = mysqlTable(
  "documents",
  {
    id: id(),
    // Received supplier invoices are not tied to a Louez reservation.
    reservationId: varchar("reservation_id", { length: 21 }),

    type: documentType.notNull(),
    number: varchar("number", { length: 50 }).notNull(),

    // File (longtext to support base64-encoded PDFs with embedded images)
    fileUrl: longtext("file_url").notNull(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    cgvSnapshot: longtext("cgv_snapshot"),

    // A signed version (1, 2…): the PDF the customer signed, frozen and never
    // written again. Null on a document rendered again from its record (the
    // contract before its signature, an invoice).
    version: int("version"),
    // The inspection a signed report belongs to.
    inspectionId: varchar("inspection_id", { length: 21 }),
    // The fingerprint of everything the PDF printed but the signature (apps/web
    // lib/signing/document-snapshot.ts). Null on a contract signed before
    // versions, kept as the PDF it was stored as.
    contentHash: varchar("content_hash", { length: 64 }),
    // The language the customer read and signed it in.
    locale: varchar("locale", { length: 10 }),
    signedAt: timestamp("signed_at", { mode: "date" }),
    signerName: varchar("signer_name", { length: 255 }),
    // How the customer signed.
    signatureMethod: varchar("signature_method", { length: 20 }).$type<ContractSignatureMethod>(),
    signatureIp: varchar("signature_ip", { length: 50 }),
    // The signing link it was signed through, and the team member who made it.
    signingLinkId: varchar("signing_link_id", { length: 21 }),
    initiatedByUserId: varchar("initiated_by_user_id", { length: 21 }),

    // Metadata
    generatedAt: timestamp("generated_at", { mode: "date" }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    // A reservation's page reads its documents: without it, a full scan of a
    // table of base64 PDFs.
    reservationIdx: index("documents_reservation_idx").on(table.reservationId),
    // One row per signed version of a reservation's document.
    signedVersionUnique: unique("documents_signed_version_unique").on(
      table.reservationId,
      table.type,
      table.version,
    ),
  }),
);

/**
 * A link a team member gives a customer to sign one document of one
 * reservation on their own device, or on a tablet handed over, without the
 * store's session (packages/api services/signing-links.ts). The link is the
 * row's id followed by a secret stored hashed. It is used once, and lasts
 * minutes: `used_at` once signed, `revoked_at` when the team took it back or
 * gave a newer one, past `expires_at` it is expired.
 */
export const signingLinks = mysqlTable(
  "signing_links",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    documentType: mysqlEnum("document_type", SIGNED_DOCUMENT_TYPES).notNull(),
    // The inspection signed, for an inspection's report.
    inspectionId: varchar("inspection_id", { length: 21 }),
    // SHA-256 hex of the link's secret.
    secretHash: varchar("secret_hash", { length: 64 }).notNull(),
    // The language the page opens in; the customer may choose another.
    locale: varchar("locale", { length: 10 }).notNull(),
    // The document's version when the link was made.
    documentVersion: int("document_version").notNull(),
    // The fingerprint of the document as it stood when the link was made: the
    // customer signs that, or nothing.
    contentHash: varchar("content_hash", { length: 64 }).notNull(),
    // The member who made it; null once their account is deleted.
    createdByUserId: varchar("created_by_user_id", { length: 21 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
    revokedAt: timestamp("revoked_at", { mode: "date" }),
    usedAt: timestamp("used_at", { mode: "date" }),
    // The signed document it produced.
    documentId: varchar("document_id", { length: 21 }),
  },
  (table) => ({
    reservationIdx: index("signing_links_reservation_idx").on(
      table.reservationId,
      table.documentType,
    ),
    storeIdx: index("signing_links_store_idx").on(table.storeId),
  }),
);

/**
 * The numbers a store gives its contracts and inspection reports, one series
 * each per year: a contract keeps the number it was given for all its
 * versions, a report the one it was first shown with.
 */
export const DOCUMENT_NUMBER_SERIES = ["contract", "inspection"] as const;
export type DocumentNumberSeries = (typeof DOCUMENT_NUMBER_SERIES)[number];

export const documentSequences = mysqlTable(
  "document_sequences",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    series: mysqlEnum("series", DOCUMENT_NUMBER_SERIES).notNull(),
    year: int("year").notNull(),
    nextNumber: int("next_number").default(1).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeSeriesYearUnique: unique("document_sequences_store_series_year_unique").on(
      table.storeId,
      table.series,
      table.year,
    ),
  }),
);

// Global account-departure totals. Deliberately stores no user, Store,
// free-text answer, or timestamp so a response cannot be linked back to a
// deleted account.
export const accountDepartureReason = mysqlEnum("account_departure_reason", [
  "too_expensive",
  "missing_features",
  "difficult_to_use",
  "no_longer_needed",
  "switched_service",
  "technical_issues",
  "privacy_concerns",
  "other",
]);

export const accountDepartureReasonCounters = mysqlTable("account_departure_reason_counters", {
  reason: accountDepartureReason.primaryKey(),
  count: int("count", { unsigned: true }).default(0).notNull(),
});

// Restricted accounting archive used only for Louez's own billing records.
// Merchant-issued and supplier invoices are deleted with the Store. The
// original user and Store IDs are absent from this encrypted snapshot.
export const legalRetentionRecords = mysqlTable(
  "legal_retention_records",
  {
    id: id(),
    retentionGroupId: varchar("retention_group_id", { length: 21 }).notNull(),
    sourceType: mysqlEnum("legal_retention_source_type", ["platform_invoice"]).notNull(),
    sourceRecordHash: varchar("source_record_hash", { length: 64 }).notNull(),
    documentNumber: varchar("document_number", { length: 255 }),
    issuedAt: date("issued_at", { mode: "string" }).notNull(),
    retainUntil: date("retain_until", { mode: "string" }).notNull(),
    legalBasis: varchar("legal_basis", { length: 100 })
      .notNull()
      .default("fr_code_commerce_l123_22"),
    encryptedPayload: longtext("encrypted_payload").notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    retentionGroupIdx: index("legal_retention_group_idx").on(table.retentionGroupId),
    retainUntilIdx: index("legal_retention_until_idx").on(table.retainUntil),
    sourceUnique: unique("legal_retention_source_unique").on(
      table.sourceType,
      table.sourceRecordHash,
    ),
  }),
);

// ============================================================================
// Electronic Invoicing
// ============================================================================

export const invoiceSequences = mysqlTable(
  "invoice_sequences",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    series: mysqlEnum("series", ["invoice", "credit_note"]).notNull(),
    year: int("year").notNull(),
    nextNumber: int("next_number").default(1).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeSeriesYearUnique: unique("invoice_sequences_store_series_year_unique").on(
      table.storeId,
      table.series,
      table.year,
    ),
    storeIdx: index("invoice_sequences_store_idx").on(table.storeId),
  }),
);

export const invoices = mysqlTable(
  "invoices",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    customerId: varchar("customer_id", { length: 21 }).notNull(),
    type: mysqlEnum("type", ["invoice", "credit_note"]).notNull(),
    kind: mysqlEnum("kind", ["initial", "complementary", "credit_note"]).notNull(),
    number: varchar("number", { length: 50 }).notNull(),
    issueDate: date("issue_date", { mode: "string" }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    sellerSnapshot: json("seller_snapshot").$type<InvoiceSellerSnapshot>().notNull(),
    buyerSnapshot: json("buyer_snapshot").$type<InvoiceBuyerSnapshot>().notNull(),
    lines: json("lines").$type<InvoiceLineSnapshot[]>().notNull(),
    vatBreakdown: json("vat_breakdown").$type<InvoiceVatBreakdownSnapshot[]>().notNull(),
    totalExclTax: decimal("total_excl_tax", {
      precision: 10,
      scale: 2,
    }).notNull(),
    totalTax: decimal("total_tax", { precision: 10, scale: 2 }).notNull(),
    totalInclTax: decimal("total_incl_tax", {
      precision: 10,
      scale: 2,
    }).notNull(),
    en16931Snapshot: json("en16931_snapshot").$type<En16931InvoiceSnapshot>().notNull(),
    documentId: varchar("document_id", { length: 21 }).notNull(),
    precedingInvoiceId: varchar("preceding_invoice_id", { length: 21 }),
    processingRule: mysqlEnum("processing_rule", ["b2b", "b2c"]).notNull(),
    transmissionStatus: mysqlEnum("transmission_status", [
      "not_applicable",
      "pending",
      "sent",
      "validated",
      "rejected",
      "failed",
    ])
      .default("not_applicable")
      .notNull(),
    superPdpInvoiceId: varchar("super_pdp_invoice_id", { length: 255 }),
    attemptCount: int("attempt_count").default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at", { mode: "date" }),
    lastError: text("last_error"),
    latestSuperPdpStatus: varchar("latest_super_pdp_status", { length: 32 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeNumberUnique: unique("invoices_store_number_unique").on(table.storeId, table.number),
    documentUnique: unique("invoices_document_unique").on(table.documentId),
    superPdpInvoiceUnique: unique("invoices_super_pdp_invoice_unique").on(table.superPdpInvoiceId),
    storeIdx: index("invoices_store_idx").on(table.storeId),
    reservationIdx: index("invoices_reservation_idx").on(table.reservationId),
    customerIdx: index("invoices_customer_idx").on(table.customerId),
    precedingInvoiceIdx: index("invoices_preceding_invoice_idx").on(table.precedingInvoiceId),
    transmissionIdx: index("invoices_transmission_idx").on(
      table.transmissionStatus,
      table.nextAttemptAt,
    ),
  }),
);

export const invoicePayments = mysqlTable(
  "invoice_payments",
  {
    id: id(),
    invoiceId: varchar("invoice_id", { length: 21 }).notNull(),
    paymentId: varchar("payment_id", { length: 21 }).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    invoicePaymentUnique: unique("invoice_payments_invoice_payment_unique").on(
      table.invoiceId,
      table.paymentId,
    ),
    invoiceIdx: index("invoice_payments_invoice_idx").on(table.invoiceId),
    paymentIdx: index("invoice_payments_payment_idx").on(table.paymentId),
  }),
);

export const receivedInvoices = mysqlTable(
  "received_invoices",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    superPdpInvoiceId: varchar("super_pdp_invoice_id", {
      length: 255,
    }).notNull(),
    sellerName: varchar("seller_name", { length: 255 }).notNull(),
    sellerIdentifier: varchar("seller_identifier", { length: 80 }).notNull(),
    number: varchar("number", { length: 50 }).notNull(),
    issueDate: date("issue_date", { mode: "string" }).notNull(),
    totalExclTax: decimal("total_excl_tax", {
      precision: 10,
      scale: 2,
    }).notNull(),
    totalTax: decimal("total_tax", { precision: 10, scale: 2 }).notNull(),
    totalInclTax: decimal("total_incl_tax", {
      precision: 10,
      scale: 2,
    }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    latestStatus: varchar("latest_status", { length: 32 }),
    ourAction: mysqlEnum("our_action", ["none", "acknowledged", "accepted", "refused"])
      .default("none")
      .notNull(),
    documentId: varchar("document_id", { length: 21 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeInvoiceUnique: unique("received_invoices_store_super_pdp_invoice_unique").on(
      table.storeId,
      table.superPdpInvoiceId,
    ),
    storeIdx: index("received_invoices_store_idx").on(table.storeId),
    issueDateIdx: index("received_invoices_issue_date_idx").on(table.issueDate),
    documentIdx: index("received_invoices_document_idx").on(table.documentId),
  }),
);

export const emailLogs = mysqlTable("email_logs", {
  id: id(),
  storeId: varchar("store_id", { length: 21 }).notNull(),
  reservationId: varchar("reservation_id", { length: 21 }),
  customerId: varchar("customer_id", { length: 21 }),

  // Email
  to: varchar("to", { length: 255 }).notNull(),
  subject: varchar("subject", { length: 500 }).notNull(),
  templateType: varchar("template_type", { length: 50 }).notNull(),

  // Result
  messageId: varchar("message_id", { length: 255 }),
  status: varchar("status", { length: 20 }).default("sent"),
  error: text("error"),

  sentAt: timestamp("sent_at", { mode: "date" }).defaultNow().notNull(),
});

export const smsLogs = mysqlTable("sms_logs", {
  id: id(),
  storeId: varchar("store_id", { length: 21 }).notNull(),
  reservationId: varchar("reservation_id", { length: 21 }),
  customerId: varchar("customer_id", { length: 21 }),

  // SMS
  to: varchar("to", { length: 50 }).notNull(),
  message: text("message").notNull(),
  templateType: varchar("template_type", { length: 50 }).notNull(),

  // Result
  messageId: varchar("message_id", { length: 255 }),
  status: varchar("status", { length: 20 }).default("sent"),
  error: text("error"),

  // Credit source tracking
  creditSource: varchar("credit_source", { length: 20 }).default("plan"), // 'plan' or 'topup'

  sentAt: timestamp("sent_at", { mode: "date" }).defaultNow().notNull(),
});

// ============================================================================
// Discord Logs (Admin notification logs)
// ============================================================================

export const discordLogs = mysqlTable("discord_logs", {
  id: id(),
  storeId: varchar("store_id", { length: 21 }).notNull(),
  reservationId: varchar("reservation_id", { length: 21 }),

  // Notification details
  eventType: varchar("event_type", { length: 50 }).notNull(),

  // Result
  status: varchar("status", { length: 20 }).default("sent").notNull(),
  error: text("error"),

  sentAt: timestamp("sent_at", { mode: "date" }).defaultNow().notNull(),
});

// ============================================================================
// SMS Credits (Prepaid SMS Balance)
// ============================================================================

export const smsCredits = mysqlTable(
  "sms_credits",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull().unique(),

    // Balance tracking
    balance: int("balance").notNull().default(0), // Current available credits
    totalPurchased: int("total_purchased").notNull().default(0), // Lifetime total purchased
    totalUsed: int("total_used").notNull().default(0), // Lifetime total used from prepaid

    // Timestamps
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("sms_credits_store_idx").on(table.storeId),
  }),
);

export const smsTopupStatus = mysqlEnum("sms_topup_status", [
  "pending",
  "completed",
  "failed",
  "refunded",
]);

export const smsTopupTransactions = mysqlTable(
  "sms_topup_transactions",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),

    // Purchase details
    quantity: int("quantity").notNull(), // Number of SMS purchased
    unitPriceCents: int("unit_price_cents").notNull(), // Price per SMS in cents (15 or 7)
    totalAmountCents: int("total_amount_cents").notNull(), // Total amount in cents
    currency: varchar("currency", { length: 3 }).notNull().default("eur"),

    // Stripe references
    stripeSessionId: varchar("stripe_session_id", { length: 255 }),
    stripePaymentIntentId: varchar("stripe_payment_intent_id", { length: 255 }),

    // Status
    status: smsTopupStatus.default("pending").notNull(),

    // Timestamps
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    completedAt: timestamp("completed_at", { mode: "date" }),
  },
  (table) => ({
    storeIdx: index("sms_topup_store_idx").on(table.storeId),
    statusIdx: index("sms_topup_status_idx").on(table.status),
    stripeSessionIdx: index("sms_topup_stripe_session_idx").on(table.stripeSessionId),
  }),
);

// ============================================================================
// Review Booster Tables
// ============================================================================

export const reviewRequestChannel = mysqlEnum("review_request_channel", ["email", "sms"]);

export const reviewRequestLogs = mysqlTable(
  "review_request_logs",
  {
    id: id(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    customerId: varchar("customer_id", { length: 21 }).notNull(),
    channel: reviewRequestChannel.notNull(),
    sentAt: timestamp("sent_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    reservationIdx: index("review_request_logs_reservation_idx").on(table.reservationId),
    storeIdx: index("review_request_logs_store_idx").on(table.storeId),
  }),
);

// ============================================================================
// Reminder Logs (Automatic pickup/return reminders)
// ============================================================================

export const reminderType = mysqlEnum("reminder_type", ["pickup", "return"]);
export const reminderChannel = mysqlEnum("reminder_channel", ["email", "sms", "discord"]);
// Who the reminder is for: the customer or the store admin/owner.
export const reminderAudience = mysqlEnum("reminder_audience", ["customer", "admin"]);

export const reminderLogs = mysqlTable(
  "reminder_logs",
  {
    id: id(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    customerId: varchar("customer_id", { length: 21 }).notNull(),
    type: reminderType.notNull(),
    channel: reminderChannel.notNull(),
    // Partitions customer vs. admin reminders so they dedupe independently.
    audience: reminderAudience.notNull().default("customer"),
    sentAt: timestamp("sent_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    reservationIdx: index("reminder_logs_reservation_idx").on(table.reservationId),
    storeIdx: index("reminder_logs_store_idx").on(table.storeId),
    // Prevent duplicate reminders (per audience, so an admin email and a
    // customer email for the same reservation/type don't collide).
    uniqueReminder: unique("reminder_logs_unique").on(
      table.reservationId,
      table.type,
      table.channel,
      table.audience,
    ),
  }),
);

// Tracks the once-a-day admin reminder digest so it is sent at most once per
// store per day per channel (the cron runs every minute).
export const adminDigestLogs = mysqlTable(
  "admin_digest_logs",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    // Store-local calendar day the digest covers, as 'YYYY-MM-DD'.
    digestDate: varchar("digest_date", { length: 10 }).notNull(),
    channel: reminderChannel.notNull(),
    sentAt: timestamp("sent_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("admin_digest_logs_store_idx").on(table.storeId),
    uniqueDigest: unique("admin_digest_logs_unique").on(
      table.storeId,
      table.digestDate,
      table.channel,
    ),
  }),
);

export const googlePlacesCache = mysqlTable(
  "google_places_cache",
  {
    id: id(),
    placeId: varchar("place_id", { length: 255 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    address: text("address"),
    rating: decimal("rating", { precision: 2, scale: 1 }),
    reviewCount: int("review_count"),
    reviews: json("reviews").$type<GoogleReview[]>(),
    mapsUrl: text("maps_url"),
    fetchedAt: timestamp("fetched_at", { mode: "date" }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
  },
  (table) => ({
    placeIdIdx: index("google_places_cache_place_id_idx").on(table.placeId),
    expiresAtIdx: index("google_places_cache_expires_at_idx").on(table.expiresAt),
  }),
);

// ============================================================================
// Payment Requests
// ============================================================================

export const paymentRequests = mysqlTable(
  "payment_requests",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    token: varchar("token", { length: 64 }).notNull().unique(),
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("EUR"),
    description: varchar("description", { length: 255 }).notNull(),
    type: mysqlEnum("type", ["rental", "custom", "late_fee"]).notNull(),
    status: mysqlEnum("status", ["pending", "completed", "cancelled"]).notNull().default("pending"),
    expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
    completedAt: timestamp("completed_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("payment_requests_store_idx").on(table.storeId),
    reservationIdx: index("payment_requests_reservation_idx").on(table.reservationId),
    tokenIdx: index("payment_requests_token_idx").on(table.token),
  }),
);

// ============================================================================
// Promo Codes
// ============================================================================

export const promoCodeType = mysqlEnum("promo_code_type", ["percentage", "fixed"]);

export const promoCodes = mysqlTable(
  "promo_codes",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    code: varchar("code", { length: 50 }).notNull(),
    description: text("description"),
    type: promoCodeType.notNull(),
    value: decimal("value", { precision: 10, scale: 2 }).notNull(),
    minimumAmount: decimal("minimum_amount", { precision: 10, scale: 2 }),
    maxUsageCount: int("max_usage_count"),
    currentUsageCount: int("current_usage_count").notNull().default(0),
    startsAt: timestamp("starts_at", { mode: "date" }),
    expiresAt: timestamp("expires_at", { mode: "date" }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("promo_codes_store_idx").on(table.storeId),
    uniqueCodePerStore: unique("promo_codes_unique_code").on(table.storeId, table.code),
    activeIdx: index("promo_codes_active_idx").on(table.storeId, table.isActive),
  }),
);

// ============================================================================
// Relations
// ============================================================================

export const usersRelations = relations(users, ({ many }) => ({
  ownedStores: many(stores),
  memberships: many(storeMembers),
  accounts: many(accounts),
  sessions: many(sessions),
  passkeys: many(passkeyTable),
}));

export const passkeyRelations = relations(passkeyTable, ({ one }) => ({
  user: one(users, { fields: [passkeyTable.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, {
    fields: [accounts.userId],
    references: [users.id],
  }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  store: one(stores, {
    fields: [subscriptions.storeId],
    references: [stores.id],
  }),
}));

export const platformFeesRelations = relations(platformFees, ({ one }) => ({
  store: one(stores, {
    fields: [platformFees.storeId],
    references: [stores.id],
  }),
  reservation: one(reservations, {
    fields: [platformFees.reservationId],
    references: [reservations.id],
  }),
  invoice: one(payAsYouGoInvoices, {
    fields: [platformFees.invoiceId],
    references: [payAsYouGoInvoices.id],
  }),
}));

export const payAsYouGoInvoicesRelations = relations(payAsYouGoInvoices, ({ one, many }) => ({
  store: one(stores, {
    fields: [payAsYouGoInvoices.storeId],
    references: [stores.id],
  }),
  fees: many(platformFees),
}));

export const storeMembersRelations = relations(storeMembers, ({ one }) => ({
  store: one(stores, {
    fields: [storeMembers.storeId],
    references: [stores.id],
  }),
  user: one(users, {
    fields: [storeMembers.userId],
    references: [users.id],
  }),
  addedByUser: one(users, {
    fields: [storeMembers.addedBy],
    references: [users.id],
    relationName: "addedByUser",
  }),
}));

export const storeInvitationsRelations = relations(storeInvitations, ({ one }) => ({
  store: one(stores, {
    fields: [storeInvitations.storeId],
    references: [stores.id],
  }),
  invitedByUser: one(users, {
    fields: [storeInvitations.invitedBy],
    references: [users.id],
  }),
}));

export const storesRelations = relations(stores, ({ one, many }) => ({
  owner: one(users, {
    fields: [stores.userId],
    references: [users.id],
  }),
  members: many(storeMembers),
  invitations: many(storeInvitations),
  subscription: one(subscriptions, {
    fields: [stores.id],
    references: [subscriptions.storeId],
  }),
  referredByStore: one(stores, {
    fields: [stores.referredByStoreId],
    references: [stores.id],
    relationName: "referrals",
  }),
  referrals: many(stores, {
    relationName: "referrals",
  }),
  categories: many(categories),
  products: many(products),
  locations: many(storeLocations),
  integrations: many(storeIntegrations),
  marketplaceChannel: one(storeMarketplaceChannels, {
    fields: [stores.id],
    references: [storeMarketplaceChannels.storeId],
  }),
  marketplaceCategoryMappings: many(storeMarketplaceCategoryMappings),
  legalProfile: one(storeLegalProfiles, {
    fields: [stores.id],
    references: [storeLegalProfiles.storeId],
  }),
  invoiceSequences: many(invoiceSequences),
  invoices: many(invoices),
  receivedInvoices: many(receivedInvoices),
  customers: many(customers),
  reservations: many(reservations),
  marketplaceBookingAttempts: many(marketplaceBookingAttempts),
  promoCodes: many(promoCodes),
  emailLogs: many(emailLogs),
  smsLogs: many(smsLogs),
}));

export const storeIntegrationsRelations = relations(storeIntegrations, ({ one, many }) => ({
  store: one(stores, {
    fields: [storeIntegrations.storeId],
    references: [stores.id],
  }),
  connectedByUser: one(users, {
    fields: [storeIntegrations.connectedByUserId],
    references: [users.id],
  }),
  credentials: one(integrationCredentials, {
    fields: [storeIntegrations.id],
    references: [integrationCredentials.integrationId],
  }),
  calendarSettings: one(storeCalendarIntegrations, {
    fields: [storeIntegrations.id],
    references: [storeCalendarIntegrations.integrationId],
  }),
  tulipSettings: one(storeTulipIntegrations, {
    fields: [storeIntegrations.id],
    references: [storeTulipIntegrations.integrationId],
  }),
  superPdpSettings: one(storeSuperPdpIntegrations, {
    fields: [storeIntegrations.id],
    references: [storeSuperPdpIntegrations.integrationId],
  }),
  calendarEvents: many(reservationCalendarEvents),
}));

export const storeLegalProfilesRelations = relations(storeLegalProfiles, ({ one }) => ({
  store: one(stores, {
    fields: [storeLegalProfiles.storeId],
    references: [stores.id],
  }),
}));

export const integrationCredentialsRelations = relations(integrationCredentials, ({ one }) => ({
  integration: one(storeIntegrations, {
    fields: [integrationCredentials.integrationId],
    references: [storeIntegrations.id],
  }),
}));

export const storeCalendarIntegrationsRelations = relations(
  storeCalendarIntegrations,
  ({ one }) => ({
    integration: one(storeIntegrations, {
      fields: [storeCalendarIntegrations.integrationId],
      references: [storeIntegrations.id],
    }),
  }),
);

export const storeTulipIntegrationsRelations = relations(storeTulipIntegrations, ({ one }) => ({
  integration: one(storeIntegrations, {
    fields: [storeTulipIntegrations.integrationId],
    references: [storeIntegrations.id],
  }),
}));

export const storeMarketplaceChannelsRelations = relations(storeMarketplaceChannels, ({ one }) => ({
  store: one(stores, {
    fields: [storeMarketplaceChannels.storeId],
    references: [stores.id],
  }),
}));

export const storeMarketplaceCategoryMappingsRelations = relations(
  storeMarketplaceCategoryMappings,
  ({ one }) => ({
    store: one(stores, {
      fields: [storeMarketplaceCategoryMappings.storeId],
      references: [stores.id],
    }),
    category: one(categories, {
      fields: [storeMarketplaceCategoryMappings.categoryId],
      references: [categories.id],
    }),
  }),
);

export const storeSuperPdpIntegrationsRelations = relations(
  storeSuperPdpIntegrations,
  ({ one }) => ({
    integration: one(storeIntegrations, {
      fields: [storeSuperPdpIntegrations.integrationId],
      references: [storeIntegrations.id],
    }),
  }),
);

export const storeLocationsRelations = relations(storeLocations, ({ one }) => ({
  store: one(stores, {
    fields: [storeLocations.storeId],
    references: [stores.id],
  }),
}));

export const promoCodesRelations = relations(promoCodes, ({ one }) => ({
  store: one(stores, {
    fields: [promoCodes.storeId],
    references: [stores.id],
  }),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  store: one(stores, {
    fields: [categories.storeId],
    references: [stores.id],
  }),
  products: many(products),
  productLinks: many(productCategories),
  marketplaceMappings: many(storeMarketplaceCategoryMappings),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  store: one(stores, {
    fields: [products.storeId],
    references: [stores.id],
  }),
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  categoryLinks: many(productCategories),
  reservationItems: many(reservationItems),
  pricingTiers: many(productPricingTiers),
  seasonalPricings: many(productSeasonalPricing),
  units: many(productUnits),
  accessories: many(productAccessories, { relationName: "productAccessories" }),
  accessoryOf: many(productAccessories, { relationName: "accessoryOf" }),
  tulipMapping: one(productsTulip, {
    fields: [products.id],
    references: [productsTulip.productId],
  }),
}));

export const productCategoriesRelations = relations(productCategories, ({ one }) => ({
  product: one(products, {
    fields: [productCategories.productId],
    references: [products.id],
  }),
  category: one(categories, {
    fields: [productCategories.categoryId],
    references: [categories.id],
  }),
}));

export const variantDefinitionsRelations = relations(variantDefinitions, ({ one, many }) => ({
  store: one(stores, {
    fields: [variantDefinitions.storeId],
    references: [stores.id],
  }),
  values: many(variantValues),
}));

export const variantValuesRelations = relations(variantValues, ({ one }) => ({
  definition: one(variantDefinitions, {
    fields: [variantValues.definitionId],
    references: [variantDefinitions.id],
  }),
}));

export const productsTulipRelations = relations(productsTulip, ({ one }) => ({
  product: one(products, {
    fields: [productsTulip.productId],
    references: [products.id],
  }),
}));

export const productPricingTiersRelations = relations(productPricingTiers, ({ one }) => ({
  product: one(products, {
    fields: [productPricingTiers.productId],
    references: [products.id],
  }),
}));

export const productSeasonalPricingRelations = relations(
  productSeasonalPricing,
  ({ one, many }) => ({
    product: one(products, {
      fields: [productSeasonalPricing.productId],
      references: [products.id],
    }),
    tiers: many(productSeasonalPricingTiers),
  }),
);

export const productSeasonalPricingTiersRelations = relations(
  productSeasonalPricingTiers,
  ({ one }) => ({
    seasonalPricing: one(productSeasonalPricing, {
      fields: [productSeasonalPricingTiers.seasonalPricingId],
      references: [productSeasonalPricing.id],
    }),
  }),
);

// ============================================================================
// Product Units (Individual Unit Tracking)
// ============================================================================

export const unitLifecycleStatus = mysqlEnum("lifecycle_status", ["active", "retired"]);

export const unitRetirementReason = mysqlEnum("retirement_reason", [
  "sold",
  "lost",
  "broken",
  "other",
]);

export const unitDowntimeReason = mysqlEnum("reason", ["maintenance", "repair", "other"]);

export const unitEventType = mysqlEnum("type", [
  "created",
  "deleted",
  "downtime_declared",
  "downtime_updated",
  "downtime_closed",
  "downtime_deleted",
  "retired",
  "reinstated",
  "assigned",
  "unassigned",
  "updated",
  "returned",
  "return_cancelled",
]);

export const productUnits = mysqlTable(
  "product_units",
  {
    id: id(),
    productId: varchar("product_id", { length: 21 }).notNull(),

    // User-defined identifier (serial number, asset tag, etc.)
    identifier: varchar("identifier", { length: 255 }).notNull(),

    // Optional internal notes (e.g., "Blue frame", "New battery 2025")
    notes: text("notes"),

    // Unit-specific photos (URLs), shown alongside the product images
    images: json("images").$type<string[]>().default([]),

    // Flexible attributes for the unit (size/color/etc)
    attributes: json("attributes").$type<UnitAttributes>(),

    // Canonical key derived from product booking axes + unit attributes
    // "__default" is used when no booking axes are configured
    combinationKey: varchar("combination_key", { length: 255 }).notNull().default("__default"),

    // Unit lifecycle status
    // Note: downtime and rental state are derived from dedicated records.
    lifecycleStatus: unitLifecycleStatus.default("active").notNull(),
    retiredAt: timestamp("retired_at", { mode: "date" }),
    retirementReason: unitRetirementReason,
    retirementNote: text("retirement_note"),
    purchasePrice: decimal("purchase_price", { precision: 10, scale: 2 }),
    purchasedAt: timestamp("purchased_at", { mode: "date" }),

    // Metadata
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    productIdx: index("product_units_product_idx").on(table.productId),
    // Enforce unique identifier per product (same identifier can exist on different products)
    uniqueIdentifierPerProduct: unique("product_units_unique_identifier").on(
      table.productId,
      table.identifier,
    ),
    // For quick lookups of active units
    lifecycleStatusIdx: index("product_units_lifecycle_status_idx").on(
      table.productId,
      table.lifecycleStatus,
    ),
    lifecycleStatusCombinationIdx: index("product_units_lifecycle_status_combination_idx").on(
      table.productId,
      table.lifecycleStatus,
      table.combinationKey,
    ),
  }),
);

export const productUnitDowntimes = mysqlTable(
  "product_unit_downtimes",
  {
    id: id(),
    productUnitId: varchar("product_unit_id", { length: 21 })
      .notNull()
      .references(() => productUnits.id, { onDelete: "cascade" }),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    reason: unitDowntimeReason.notNull(),
    startsAt: timestamp("starts_at", { mode: "date" }).notNull(),
    endsAt: timestamp("ends_at", { mode: "date" }),
    note: text("note"),
    createdByUserId: varchar("created_by_user_id", { length: 21 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    unitStartsAtIdx: index("product_unit_downtimes_unit_starts_at_idx").on(
      table.productUnitId,
      table.startsAt,
    ),
    storeIdx: index("product_unit_downtimes_store_idx").on(table.storeId),
    activeAtIdx: index("product_unit_downtimes_active_at_idx").on(
      table.storeId,
      table.startsAt,
      table.endsAt,
    ),
  }),
);

export const productUnitDowntimesRelations = relations(productUnitDowntimes, ({ one }) => ({
  unit: one(productUnits, {
    fields: [productUnitDowntimes.productUnitId],
    references: [productUnits.id],
  }),
}));

export const productUnitEvents = mysqlTable(
  "product_unit_events",
  {
    id: id(),
    productUnitId: varchar("product_unit_id", { length: 21 }).references(() => productUnits.id, {
      onDelete: "set null",
    }),
    identifierSnapshot: varchar("identifier_snapshot", { length: 255 }),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    type: unitEventType.notNull(),
    actorUserId: varchar("actor_user_id", { length: 21 }),
    payload: json("payload").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    unitCreatedAtIdx: index("product_unit_events_unit_created_at_idx").on(
      table.productUnitId,
      table.createdAt,
    ),
  }),
);

export const productUnitEventsRelations = relations(productUnitEvents, ({ one }) => ({
  unit: one(productUnits, {
    fields: [productUnitEvents.productUnitId],
    references: [productUnits.id],
  }),
}));

export const productUnitsRelations = relations(productUnits, ({ one, many }) => ({
  product: one(products, {
    fields: [productUnits.productId],
    references: [products.id],
  }),
  downtimes: many(productUnitDowntimes),
  events: many(productUnitEvents),
  reservationAssignments: many(reservationItemUnits),
}));

// ============================================================================
// Reservation Item Units (Unit Assignment to Reservations)
// ============================================================================

export const reservationItemUnits = mysqlTable(
  "reservation_item_units",
  {
    id: id(),
    reservationItemId: varchar("reservation_item_id", {
      length: 21,
    }).notNull(),
    productUnitId: varchar("product_unit_id", { length: 21 }),

    // Snapshot of identifier at assignment time (for contract/history accuracy
    // even if the unit is renamed later)
    identifierSnapshot: varchar("identifier_snapshot", {
      length: 255,
    }).notNull(),

    // When the unit was assigned
    assignedAt: timestamp("assigned_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    reservationItemIdx: index("reservation_item_units_item_idx").on(table.reservationItemId),
    productUnitIdx: index("reservation_item_units_unit_idx").on(table.productUnitId),
    // Prevent assigning the same unit twice to the same reservation item
    uniqueAssignment: unique("reservation_item_units_unique").on(
      table.reservationItemId,
      table.productUnitId,
    ),
    reservationItemFk: foreignKey({
      name: "riu_reservation_item_fk",
      columns: [table.reservationItemId],
      foreignColumns: [reservationItems.id],
    }).onDelete("cascade"),
    productUnitFk: foreignKey({
      name: "riu_product_unit_fk",
      columns: [table.productUnitId],
      foreignColumns: [productUnits.id],
    }).onDelete("set null"),
  }),
);

export const reservationItemUnitsRelations = relations(reservationItemUnits, ({ one }) => ({
  reservationItem: one(reservationItems, {
    fields: [reservationItemUnits.reservationItemId],
    references: [reservationItems.id],
  }),
  productUnit: one(productUnits, {
    fields: [reservationItemUnits.productUnitId],
    references: [productUnits.id],
  }),
}));

// ============================================================================
// Reservation Item Returns (part of a line given back during the rental)
// ============================================================================

/**
 * A partial return: part of an ongoing reservation's line given back before
 * the reservation is returned whole. One row per line per return action
 * (`action_key`, unique on its line, so the same action sent again writes
 * nothing twice). `quantity` counts every unit given back, the tracked units
 * listed in `reservation_item_return_units` included. What it gives back is
 * free from `returned_at` plus the store's turnover buffer. A cancelled
 * return keeps its row, dated, and holds no stock any more.
 */
export const reservationItemReturns = mysqlTable(
  "reservation_item_returns",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    reservationItemId: varchar("reservation_item_id", { length: 21 }).notNull(),
    actionKey: varchar("action_key", { length: 64 }).notNull(),
    quantity: int("quantity").notNull(),
    returnedAt: timestamp("returned_at", { mode: "date" }).notNull(),
    // Null for a write no person made (an API key).
    returnedByUserId: varchar("returned_by_user_id", { length: 21 }),
    cancelledAt: timestamp("cancelled_at", { mode: "date" }),
    cancelledByUserId: varchar("cancelled_by_user_id", { length: 21 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    reservationIdx: index("reservation_item_returns_reservation_idx").on(table.reservationId),
    storeIdx: index("reservation_item_returns_store_idx").on(table.storeId),
    uniqueAction: unique("reservation_item_returns_action_unique").on(
      table.reservationItemId,
      table.actionKey,
    ),
    // A line removed from a reservation takes its returns along.
    reservationItemFk: foreignKey({
      name: "rir_reservation_item_fk",
      columns: [table.reservationItemId],
      foreignColumns: [reservationItems.id],
    }).onDelete("cascade"),
  }),
);

/** The tracked units a partial return gave back, each counted once in its quantity. */
export const reservationItemReturnUnits = mysqlTable(
  "reservation_item_return_units",
  {
    id: id(),
    returnId: varchar("return_id", { length: 21 }).notNull(),
    productUnitId: varchar("product_unit_id", { length: 21 }),
    // The unit's identifier when it came back, kept if the unit is renamed or deleted.
    identifierSnapshot: varchar("identifier_snapshot", { length: 255 }).notNull(),
    // The maintenance the unit went into when it came back damaged, if any.
    downtimeId: varchar("downtime_id", { length: 21 }),
  },
  (table) => ({
    uniqueUnit: unique("reservation_item_return_units_unique").on(
      table.returnId,
      table.productUnitId,
    ),
    productUnitIdx: index("reservation_item_return_units_unit_idx").on(table.productUnitId),
    returnFk: foreignKey({
      name: "riru_return_fk",
      columns: [table.returnId],
      foreignColumns: [reservationItemReturns.id],
    }).onDelete("cascade"),
    productUnitFk: foreignKey({
      name: "riru_product_unit_fk",
      columns: [table.productUnitId],
      foreignColumns: [productUnits.id],
    }).onDelete("set null"),
    downtimeFk: foreignKey({
      name: "riru_downtime_fk",
      columns: [table.downtimeId],
      foreignColumns: [productUnitDowntimes.id],
    }).onDelete("set null"),
  }),
);

export const reservationItemReturnsRelations = relations(
  reservationItemReturns,
  ({ one, many }) => ({
    reservationItem: one(reservationItems, {
      fields: [reservationItemReturns.reservationItemId],
      references: [reservationItems.id],
    }),
    units: many(reservationItemReturnUnits),
  }),
);

export const reservationItemReturnUnitsRelations = relations(
  reservationItemReturnUnits,
  ({ one }) => ({
    return: one(reservationItemReturns, {
      fields: [reservationItemReturnUnits.returnId],
      references: [reservationItemReturns.id],
    }),
  }),
);

// ============================================================================
// Reservation Late Fees (what a late return costs)
// ============================================================================

/**
 * What the late returns of a reservation cost its customer, apart from its
 * total: a late fee is owed on its own and never changes `total_amount`. One
 * row per late line of a return when the rental's own prices are charged, one
 * row for the whole return when an amount per day is. Money received for them
 * is a `payments` row of type `late_fee`.
 *
 * What is owed is the sum of `amount` over the rows without `cancelled_at`.
 */
export const reservationLateFees = mysqlTable(
  "reservation_late_fees",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    // The partial return it comes from; null for the return of everything left.
    returnId: varchar("return_id", { length: 21 }),
    // The line back late, how many of it, and its tax rate. The line and the
    // quantity are null with an amount per day; the rate is null outside tax.
    reservationItemId: varchar("reservation_item_id", { length: 21 }),
    quantity: int("quantity"),
    taxRate: decimal("tax_rate", { precision: 5, scale: 2 }),
    // When it was due and when it came back, as the fee was computed.
    dueAt: timestamp("due_at", { mode: "date" }).notNull(),
    returnedAt: timestamp("returned_at", { mode: "date" }).notNull(),
    // What the reservation's rule gave, tax included. Never changed.
    computedAmount: decimal("computed_amount", { precision: 10, scale: 2 }).notNull(),
    // What is owed, tax included: as computed, as the store typed it, or 0 once waived.
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
    // Proposed and not charged: the return was recorded seven days late or more, and
    // the store has not decided yet. Its amount is 0 until then.
    suggested: boolean("suggested").default(false).notNull(),
    // The store cancelled the fee, and why.
    waivedAt: timestamp("waived_at", { mode: "date" }),
    waiveReason: varchar("waive_reason", { length: 255 }),
    // The return itself was undone: the row counts for nothing any more.
    cancelledAt: timestamp("cancelled_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("reservation_late_fees_store_idx").on(table.storeId),
    returnIdx: index("reservation_late_fees_return_idx").on(table.returnId),
    // Its index serves the reads by reservation.
    reservationFk: foreignKey({
      name: "rlf_reservation_fk",
      columns: [table.reservationId],
      foreignColumns: [reservations.id],
    }).onDelete("cascade"),
  }),
);

export const reservationLateFeesRelations = relations(reservationLateFees, ({ one }) => ({
  reservation: one(reservations, {
    fields: [reservationLateFees.reservationId],
    references: [reservations.id],
  }),
}));

// ============================================================================
// Reservation Item Details (item-scope custom field values, per rented unit)
// ============================================================================

/**
 * What was recorded for one rented unit (`unit_index` 0..quantity-1): who
 * uses it and the values of item-scope custom fields. JSON because the block
 * is always read and written whole, never filtered in SQL; keys without a
 * live definition are ignored by readers.
 */
export const reservationItemDetails = mysqlTable(
  "reservation_item_details",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    reservationItemId: varchar("reservation_item_id", { length: 21 }).notNull(),
    unitIndex: int("unit_index").notNull(),
    participantName: varchar("participant_name", { length: 100 }),
    values: json("values").$type<CustomerFieldValues>().notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    uniqueItemUnit: unique("reservation_item_details_item_unit_unique").on(
      table.reservationItemId,
      table.unitIndex,
    ),
    reservationIdx: index("reservation_item_details_reservation_idx").on(table.reservationId),
    storeIdx: index("reservation_item_details_store_idx").on(table.storeId),
    // A line removed from a reservation takes what was recorded for it along.
    reservationItemFk: foreignKey({
      name: "rid_reservation_item_fk",
      columns: [table.reservationItemId],
      foreignColumns: [reservationItems.id],
    }).onDelete("cascade"),
  }),
);

export const reservationItemDetailsRelations = relations(reservationItemDetails, ({ one }) => ({
  reservation: one(reservations, {
    fields: [reservationItemDetails.reservationId],
    references: [reservations.id],
  }),
  reservationItem: one(reservationItems, {
    fields: [reservationItemDetails.reservationItemId],
    references: [reservationItems.id],
  }),
}));

// ============================================================================
// Product Accessories (Upsell/Cross-sell)
// ============================================================================

export const productAccessories = mysqlTable(
  "product_accessories",
  {
    id: id(),
    productId: varchar("product_id", { length: 21 })
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    accessoryId: varchar("accessory_id", { length: 21 })
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    required: boolean("required").notNull().default(false),
    quantity: int("quantity").notNull().default(1),
    displayOrder: int("display_order").default(0),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    productIdx: index("product_accessories_product_idx").on(table.productId),
    accessoryIdx: index("product_accessories_accessory_idx").on(table.accessoryId),
    uniqueProductAccessory: unique("product_accessories_unique").on(
      table.productId,
      table.accessoryId,
    ),
  }),
);

export const productAccessoriesRelations = relations(productAccessories, ({ one }) => ({
  product: one(products, {
    fields: [productAccessories.productId],
    references: [products.id],
    relationName: "productAccessories",
  }),
  accessory: one(products, {
    fields: [productAccessories.accessoryId],
    references: [products.id],
    relationName: "accessoryOf",
  }),
}));

export const customersRelations = relations(customers, ({ one, many }) => ({
  store: one(stores, {
    fields: [customers.storeId],
    references: [stores.id],
  }),
  reservations: many(reservations),
  invoices: many(invoices),
  sessions: many(customerSessions),
  fieldValues: many(customerFieldValues),
}));

export const customerFieldDefinitionsRelations = relations(
  customerFieldDefinitions,
  ({ one, many }) => ({
    store: one(stores, {
      fields: [customerFieldDefinitions.storeId],
      references: [stores.id],
    }),
    values: many(customerFieldValues),
    targets: many(customerFieldTargets),
  }),
);

export const customerFieldTargetsRelations = relations(customerFieldTargets, ({ one }) => ({
  definition: one(customerFieldDefinitions, {
    fields: [customerFieldTargets.definitionId],
    references: [customerFieldDefinitions.id],
  }),
}));

export const customerFieldValuesRelations = relations(customerFieldValues, ({ one }) => ({
  customer: one(customers, {
    fields: [customerFieldValues.customerId],
    references: [customers.id],
  }),
  definition: one(customerFieldDefinitions, {
    fields: [customerFieldValues.definitionId],
    references: [customerFieldDefinitions.id],
  }),
}));

export const customerSessionsRelations = relations(customerSessions, ({ one }) => ({
  customer: one(customers, {
    fields: [customerSessions.customerId],
    references: [customers.id],
  }),
}));

export const reservationsRelations = relations(reservations, ({ one, many }) => ({
  store: one(stores, {
    fields: [reservations.storeId],
    references: [stores.id],
  }),
  customer: one(customers, {
    fields: [reservations.customerId],
    references: [customers.id],
  }),
  marketplaceBookingAttempt: one(marketplaceBookingAttempts, {
    fields: [reservations.id],
    references: [marketplaceBookingAttempts.reservationId],
  }),
  promoCode: one(promoCodes, {
    fields: [reservations.promoCodeId],
    references: [promoCodes.id],
  }),
  preparedByUser: one(users, {
    fields: [reservations.preparedBy],
    references: [users.id],
  }),
  items: many(reservationItems),
  payments: many(payments),
  documents: many(documents),
  activity: many(reservationActivity),
  calendarEvents: many(reservationCalendarEvents),
  invoices: many(invoices),
  itemDetails: many(reservationItemDetails),
  lateFees: many(reservationLateFees),
}));

export const marketplaceBookingAttemptsRelations = relations(
  marketplaceBookingAttempts,
  ({ one }) => ({
    store: one(stores, {
      fields: [marketplaceBookingAttempts.storeId],
      references: [stores.id],
    }),
    reservation: one(reservations, {
      fields: [marketplaceBookingAttempts.reservationId],
      references: [reservations.id],
    }),
  }),
);

export const reservationCalendarEventsRelations = relations(
  reservationCalendarEvents,
  ({ one }) => ({
    reservation: one(reservations, {
      fields: [reservationCalendarEvents.reservationId],
      references: [reservations.id],
    }),
    integration: one(storeIntegrations, {
      fields: [reservationCalendarEvents.integrationId],
      references: [storeIntegrations.id],
    }),
  }),
);

export const reservationItemsRelations = relations(reservationItems, ({ one, many }) => ({
  reservation: one(reservations, {
    fields: [reservationItems.reservationId],
    references: [reservations.id],
  }),
  product: one(products, {
    fields: [reservationItems.productId],
    references: [products.id],
  }),
  assignedUnits: many(reservationItemUnits),
  details: many(reservationItemDetails),
  returns: many(reservationItemReturns),
}));

export const paymentsRelations = relations(payments, ({ one, many }) => ({
  reservation: one(reservations, {
    fields: [payments.reservationId],
    references: [reservations.id],
  }),
  invoiceLinks: many(invoicePayments),
}));

export const documentsRelations = relations(documents, ({ one }) => ({
  reservation: one(reservations, {
    fields: [documents.reservationId],
    references: [reservations.id],
  }),
  invoice: one(invoices, {
    fields: [documents.id],
    references: [invoices.documentId],
  }),
  receivedInvoice: one(receivedInvoices, {
    fields: [documents.id],
    references: [receivedInvoices.documentId],
  }),
}));

export const invoiceSequencesRelations = relations(invoiceSequences, ({ one }) => ({
  store: one(stores, {
    fields: [invoiceSequences.storeId],
    references: [stores.id],
  }),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  store: one(stores, {
    fields: [invoices.storeId],
    references: [stores.id],
  }),
  reservation: one(reservations, {
    fields: [invoices.reservationId],
    references: [reservations.id],
  }),
  customer: one(customers, {
    fields: [invoices.customerId],
    references: [customers.id],
  }),
  document: one(documents, {
    fields: [invoices.documentId],
    references: [documents.id],
  }),
  precedingInvoice: one(invoices, {
    fields: [invoices.precedingInvoiceId],
    references: [invoices.id],
    relationName: "invoiceCorrections",
  }),
  corrections: many(invoices, {
    relationName: "invoiceCorrections",
  }),
  paymentLinks: many(invoicePayments),
}));

export const invoicePaymentsRelations = relations(invoicePayments, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoicePayments.invoiceId],
    references: [invoices.id],
  }),
  payment: one(payments, {
    fields: [invoicePayments.paymentId],
    references: [payments.id],
  }),
}));

export const receivedInvoicesRelations = relations(receivedInvoices, ({ one }) => ({
  store: one(stores, {
    fields: [receivedInvoices.storeId],
    references: [stores.id],
  }),
  document: one(documents, {
    fields: [receivedInvoices.documentId],
    references: [documents.id],
  }),
}));

export const reservationActivityRelations = relations(reservationActivity, ({ one }) => ({
  reservation: one(reservations, {
    fields: [reservationActivity.reservationId],
    references: [reservations.id],
  }),
  user: one(users, {
    fields: [reservationActivity.userId],
    references: [users.id],
  }),
}));

export const emailLogsRelations = relations(emailLogs, ({ one }) => ({
  store: one(stores, {
    fields: [emailLogs.storeId],
    references: [stores.id],
  }),
  reservation: one(reservations, {
    fields: [emailLogs.reservationId],
    references: [reservations.id],
  }),
  customer: one(customers, {
    fields: [emailLogs.customerId],
    references: [customers.id],
  }),
}));

export const smsLogsRelations = relations(smsLogs, ({ one }) => ({
  store: one(stores, {
    fields: [smsLogs.storeId],
    references: [stores.id],
  }),
  reservation: one(reservations, {
    fields: [smsLogs.reservationId],
    references: [reservations.id],
  }),
  customer: one(customers, {
    fields: [smsLogs.customerId],
    references: [customers.id],
  }),
}));

export const discordLogsRelations = relations(discordLogs, ({ one }) => ({
  store: one(stores, {
    fields: [discordLogs.storeId],
    references: [stores.id],
  }),
  reservation: one(reservations, {
    fields: [discordLogs.reservationId],
    references: [reservations.id],
  }),
}));

export const smsCreditsRelations = relations(smsCredits, ({ one }) => ({
  store: one(stores, {
    fields: [smsCredits.storeId],
    references: [stores.id],
  }),
}));

export const smsTopupTransactionsRelations = relations(smsTopupTransactions, ({ one }) => ({
  store: one(stores, {
    fields: [smsTopupTransactions.storeId],
    references: [stores.id],
  }),
}));

export const reviewRequestLogsRelations = relations(reviewRequestLogs, ({ one }) => ({
  reservation: one(reservations, {
    fields: [reviewRequestLogs.reservationId],
    references: [reservations.id],
  }),
  store: one(stores, {
    fields: [reviewRequestLogs.storeId],
    references: [stores.id],
  }),
  customer: one(customers, {
    fields: [reviewRequestLogs.customerId],
    references: [customers.id],
  }),
}));

export const reminderLogsRelations = relations(reminderLogs, ({ one }) => ({
  reservation: one(reservations, {
    fields: [reminderLogs.reservationId],
    references: [reservations.id],
  }),
  store: one(stores, {
    fields: [reminderLogs.storeId],
    references: [stores.id],
  }),
  customer: one(customers, {
    fields: [reminderLogs.customerId],
    references: [customers.id],
  }),
}));

// ============================================================================
// Analytics Tables
// ============================================================================

export const pageType = mysqlEnum("page_type", [
  "home",
  "catalog",
  "product",
  "cart",
  "checkout",
  "confirmation",
  "account",
  "rental",
]);

export const deviceType = mysqlEnum("device_type", ["mobile", "tablet", "desktop"]);

export const pageViews = mysqlTable(
  "page_views",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    sessionId: varchar("session_id", { length: 36 }).notNull(), // UUID for anonymous tracking
    page: pageType.notNull(),
    productId: varchar("product_id", { length: 21 }), // If viewing a product page
    categoryId: varchar("category_id", { length: 21 }), // If filtering by category
    referrer: varchar("referrer", { length: 500 }), // Where the user came from
    // The link's `via` parameter, set by the dashboard's share tools (VISIT_SOURCES
    // in packages/api contracts/visibility.ts): the channel the visit came from.
    source: varchar("source", { length: 20 }),
    // The AI assistant whose answer the visit came from (AI_ASSISTANTS in packages/api
    // contracts/ai-visibility.ts), read from the referrer or the link's utm_source.
    aiAssistant: varchar("ai_assistant", { length: 20 }),
    // The store partner whose link the visitor followed (store_partners, `?partner=`),
    // read from the storefront's partner cookie: kept for the whole attribution window.
    partnerId: varchar("partner_id", { length: 21 }),
    device: deviceType.default("desktop"),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("page_views_store_idx").on(table.storeId),
    sessionIdx: index("page_views_session_idx").on(table.sessionId),
    storeCreatedIdx: index("page_views_store_created_idx").on(table.storeId, table.createdAt),
    productIdx: index("page_views_product_idx").on(table.productId),
  }),
);

export const storefrontEventType = mysqlEnum("storefront_event_type", [
  "product_view",
  "add_to_cart",
  "remove_from_cart",
  "update_quantity",
  "checkout_started",
  "checkout_completed",
  "checkout_abandoned",
  "payment_initiated",
  "payment_completed",
  "payment_failed",
  "login_requested",
  "login_completed",
]);

export const storefrontEvents = mysqlTable(
  "storefront_events",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    sessionId: varchar("session_id", { length: 36 }).notNull(),
    customerId: varchar("customer_id", { length: 21 }), // If logged in
    eventType: storefrontEventType.notNull(),
    metadata: json("metadata").$type<Record<string, unknown>>(), // productId, quantity, amount, etc.
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("storefront_events_store_idx").on(table.storeId),
    sessionIdx: index("storefront_events_session_idx").on(table.sessionId),
    storeCreatedIdx: index("storefront_events_store_created_idx").on(
      table.storeId,
      table.createdAt,
    ),
    eventTypeIdx: index("storefront_events_type_idx").on(table.eventType),
  }),
);

export const dailyStats = mysqlTable(
  "daily_stats",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    date: timestamp("date", { mode: "date" }).notNull(), // The store's calendar day, at 00:00 UTC
    pageViews: int("page_views").default(0).notNull(),
    uniqueVisitors: int("unique_visitors").default(0).notNull(),
    productViews: int("product_views").default(0).notNull(),
    cartAdditions: int("cart_additions").default(0).notNull(),
    checkoutStarted: int("checkout_started").default(0).notNull(),
    checkoutCompleted: int("checkout_completed").default(0).notNull(),
    reservationsCreated: int("reservations_created").default(0).notNull(),
    reservationsConfirmed: int("reservations_confirmed").default(0).notNull(),
    revenue: decimal("revenue", { precision: 10, scale: 2 }).default("0").notNull(),
    averageCartValue: decimal("average_cart_value", {
      precision: 10,
      scale: 2,
    }).default("0"),
    mobileVisitors: int("mobile_visitors").default(0).notNull(),
    tabletVisitors: int("tablet_visitors").default(0).notNull(),
    desktopVisitors: int("desktop_visitors").default(0).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    uniqueStoreDate: unique("daily_stats_unique_store_date").on(table.storeId, table.date),
    storeIdx: index("daily_stats_store_idx").on(table.storeId),
    dateIdx: index("daily_stats_date_idx").on(table.date),
    storeDateIdx: index("daily_stats_store_date_idx").on(table.storeId, table.date),
  }),
);

export const productStats = mysqlTable(
  "product_stats",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    productId: varchar("product_id", { length: 21 }).notNull(),
    date: timestamp("date", { mode: "date" }).notNull(), // As in dailyStats
    views: int("views").default(0).notNull(),
    cartAdditions: int("cart_additions").default(0).notNull(),
    reservations: int("reservations").default(0).notNull(),
    revenue: decimal("revenue", { precision: 10, scale: 2 }).default("0").notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    uniqueProductDate: unique("product_stats_unique").on(
      table.storeId,
      table.productId,
      table.date,
    ),
    storeIdx: index("product_stats_store_idx").on(table.storeId),
    productIdx: index("product_stats_product_idx").on(table.productId),
    dateIdx: index("product_stats_date_idx").on(table.date),
  }),
);

// Analytics Relations
export const pageViewsRelations = relations(pageViews, ({ one }) => ({
  store: one(stores, {
    fields: [pageViews.storeId],
    references: [stores.id],
  }),
  product: one(products, {
    fields: [pageViews.productId],
    references: [products.id],
  }),
  category: one(categories, {
    fields: [pageViews.categoryId],
    references: [categories.id],
  }),
}));

export const storefrontEventsRelations = relations(storefrontEvents, ({ one }) => ({
  store: one(stores, {
    fields: [storefrontEvents.storeId],
    references: [stores.id],
  }),
  customer: one(customers, {
    fields: [storefrontEvents.customerId],
    references: [customers.id],
  }),
}));

export const dailyStatsRelations = relations(dailyStats, ({ one }) => ({
  store: one(stores, {
    fields: [dailyStats.storeId],
    references: [stores.id],
  }),
}));

export const productStatsRelations = relations(productStats, ({ one }) => ({
  store: one(stores, {
    fields: [productStats.storeId],
    references: [stores.id],
  }),
  product: one(products, {
    fields: [productStats.productId],
    references: [products.id],
  }),
}));

// ============================================================================
// Inspection Tables (Etat des lieux)
// ============================================================================

/**
 * Inspection template scope determines inheritance:
 * - store: Default template for all products in the store
 * - category: Template for products in a specific category
 * - product: Template for a specific product (highest priority)
 */
export const inspectionTemplateScope = mysqlEnum("inspection_template_scope", [
  "store",
  "category",
  "product",
]);

/**
 * Field types for inspection template fields
 */
export const inspectionFieldType = mysqlEnum("inspection_field_type", [
  "checkbox", // Simple yes/no (e.g., "Brakes working")
  "rating", // 1-5 scale (e.g., "Tire condition")
  "text", // Free text notes
  "number", // Numeric value (e.g., "Operating hours: 150")
  "select", // Dropdown options (e.g., "Good/Fair/Poor")
]);

/**
 * Inspection type: departure (pickup) or return
 */
export const inspectionType = mysqlEnum("inspection_type", [
  "departure", // Check-out inspection when customer picks up
  "return", // Check-in inspection when customer returns
]);

/**
 * Inspection status workflow
 */
export const inspectionStatus = mysqlEnum("inspection_status", [
  "draft", // In progress, not yet completed
  "completed", // Inspection finished by staff
  "signed", // Customer signed the inspection
]);

/**
 * Overall condition rating for quick assessment
 */
export const conditionRating = mysqlEnum("condition_rating", [
  "excellent", // Perfect condition
  "good", // Minor wear, acceptable
  "fair", // Noticeable wear, still functional
  "damaged", // Damage detected, needs attention
]);

/**
 * Inspection templates define what points to check for products
 */
export const inspectionTemplates = mysqlTable(
  "inspection_templates",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    scope: inspectionTemplateScope.notNull(),
    categoryId: varchar("category_id", { length: 21 }), // If scope = 'category'
    productId: varchar("product_id", { length: 21 }), // If scope = 'product'
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    isActive: boolean("is_active").default(true).notNull(),
    displayOrder: int("display_order").default(0).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("inspection_templates_store_idx").on(table.storeId),
    categoryIdx: index("inspection_templates_category_idx").on(table.categoryId),
    productIdx: index("inspection_templates_product_idx").on(table.productId),
    // One template per scope/target combination
    uniqueScope: unique("inspection_templates_unique_scope").on(
      table.storeId,
      table.scope,
      table.categoryId,
      table.productId,
    ),
  }),
);

/**
 * Individual inspection points within a template
 */
export const inspectionTemplateFields = mysqlTable(
  "inspection_template_fields",
  {
    id: id(),
    templateId: varchar("template_id", { length: 21 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    fieldType: inspectionFieldType.notNull(),
    options: json("options").$type<string[]>(), // For 'select' type
    ratingMin: int("rating_min").default(1), // For 'rating' type
    ratingMax: int("rating_max").default(5), // For 'rating' type
    numberUnit: varchar("number_unit", { length: 50 }), // For 'number' type (e.g., "hours", "km")
    isRequired: boolean("is_required").default(false).notNull(),
    sectionName: varchar("section_name", { length: 100 }), // Optional grouping
    displayOrder: int("display_order").default(0).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    templateIdx: index("inspection_template_fields_template_idx").on(table.templateId),
    orderIdx: index("inspection_template_fields_order_idx").on(
      table.templateId,
      table.displayOrder,
    ),
  }),
);

/**
 * Inspection records for reservations
 */
export const inspections = mysqlTable(
  "inspections",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    reservationId: varchar("reservation_id", { length: 21 }).notNull(),
    type: inspectionType.notNull(),
    status: inspectionStatus.default("draft").notNull(),
    // Template reference (snapshot stored for historical accuracy)
    templateId: varchar("template_id", { length: 21 }),
    templateSnapshot: json("template_snapshot").$type<{
      id: string;
      name: string;
      fields: Array<{
        id: string;
        name: string;
        fieldType: string;
        options?: string[];
        ratingMin?: number;
        ratingMax?: number;
        numberUnit?: string;
        isRequired: boolean;
        sectionName?: string;
      }>;
    }>(),
    // General notes
    notes: text("notes"),
    // Performed by
    performedById: varchar("performed_by_id", { length: 21 }),
    performedAt: timestamp("performed_at", { mode: "date" }),
    // The report's number, given the first time it is shown (document_sequences)
    // and kept for every version of it.
    reportNumber: varchar("report_number", { length: 50 }),
    // Customer signature
    customerSignature: longtext("customer_signature"), // Base64 signature image
    signedAt: timestamp("signed_at", { mode: "date" }),
    signatureIp: varchar("signature_ip", { length: 50 }),
    // A signature recorded before Louez kept signed reports, set aside when the
    // report was reopened: its PDF was not kept, its version number stays taken.
    legacySignature: json("legacy_signature").$type<LegacyInspectionSignature>(),
    // Damage assessment
    hasDamage: boolean("has_damage").default(false).notNull(),
    damageDescription: text("damage_description"),
    estimatedDamageCost: decimal("estimated_damage_cost", {
      precision: 10,
      scale: 2,
    }),
    damagePaymentId: varchar("damage_payment_id", { length: 21 }), // Link to payment if charged
    // Timestamps
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("inspections_store_idx").on(table.storeId),
    reservationIdx: index("inspections_reservation_idx").on(table.reservationId),
    // One inspection per type per reservation
    uniqueTypePerReservation: unique("inspections_unique_type").on(table.reservationId, table.type),
  }),
);

/**
 * Per-item inspection within a reservation
 */
export const inspectionItems = mysqlTable(
  "inspection_items",
  {
    id: id(),
    inspectionId: varchar("inspection_id", { length: 21 }).notNull(),
    reservationItemId: varchar("reservation_item_id", { length: 21 }).notNull(),
    productUnitId: varchar("product_unit_id", { length: 21 }), // If unit tracking enabled
    // Product snapshot for historical reference
    productSnapshot: json("product_snapshot")
      .$type<{
        name: string;
        unitIdentifier?: string;
      }>()
      .notNull(),
    // Overall quick assessment
    overallCondition: conditionRating,
    notes: text("notes"),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    inspectionIdx: index("inspection_items_inspection_idx").on(table.inspectionId),
    reservationItemIdx: index("inspection_items_reservation_item_idx").on(table.reservationItemId),
    unitIdx: index("inspection_items_unit_idx").on(table.productUnitId),
  }),
);

/**
 * Field values recorded during inspection
 */
export const inspectionFieldValues = mysqlTable(
  "inspection_field_values",
  {
    id: id(),
    inspectionItemId: varchar("inspection_item_id", { length: 21 }).notNull(),
    templateFieldId: varchar("template_field_id", { length: 21 }).notNull(),
    // Field snapshot for historical reference
    fieldSnapshot: json("field_snapshot")
      .$type<{
        name: string;
        fieldType: string;
        sectionName?: string;
      }>()
      .notNull(),
    // Values (only one used based on type)
    checkboxValue: boolean("checkbox_value"),
    ratingValue: int("rating_value"),
    textValue: text("text_value"),
    numberValue: decimal("number_value", { precision: 15, scale: 4 }),
    selectValue: varchar("select_value", { length: 255 }),
    // Quick flag for filtering issues
    hasIssue: boolean("has_issue").default(false).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    itemIdx: index("inspection_field_values_item_idx").on(table.inspectionItemId),
    fieldIdx: index("inspection_field_values_field_idx").on(table.templateFieldId),
    issueIdx: index("inspection_field_values_issue_idx").on(table.inspectionItemId, table.hasIssue),
  }),
);

/**
 * Photos taken during inspection
 */
export const inspectionPhotos = mysqlTable(
  "inspection_photos",
  {
    id: id(),
    inspectionItemId: varchar("inspection_item_id", { length: 21 }).notNull(),
    fieldValueId: varchar("field_value_id", { length: 21 }), // Optional link to specific field
    // R2/S3 storage keys
    photoKey: varchar("photo_key", { length: 255 }).notNull(),
    photoUrl: text("photo_url").notNull(),
    thumbnailKey: varchar("thumbnail_key", { length: 255 }),
    thumbnailUrl: text("thumbnail_url"),
    // Metadata
    caption: text("caption"),
    displayOrder: int("display_order").default(0).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    itemIdx: index("inspection_photos_item_idx").on(table.inspectionItemId),
    fieldValueIdx: index("inspection_photos_field_value_idx").on(table.fieldValueId),
  }),
);

// ============================================================================
// Inspection Relations
// ============================================================================

export const inspectionTemplatesRelations = relations(inspectionTemplates, ({ one, many }) => ({
  store: one(stores, {
    fields: [inspectionTemplates.storeId],
    references: [stores.id],
  }),
  category: one(categories, {
    fields: [inspectionTemplates.categoryId],
    references: [categories.id],
  }),
  product: one(products, {
    fields: [inspectionTemplates.productId],
    references: [products.id],
  }),
  fields: many(inspectionTemplateFields),
}));

export const inspectionTemplateFieldsRelations = relations(inspectionTemplateFields, ({ one }) => ({
  template: one(inspectionTemplates, {
    fields: [inspectionTemplateFields.templateId],
    references: [inspectionTemplates.id],
  }),
}));

export const inspectionsRelations = relations(inspections, ({ one, many }) => ({
  store: one(stores, {
    fields: [inspections.storeId],
    references: [stores.id],
  }),
  reservation: one(reservations, {
    fields: [inspections.reservationId],
    references: [reservations.id],
  }),
  template: one(inspectionTemplates, {
    fields: [inspections.templateId],
    references: [inspectionTemplates.id],
  }),
  performedBy: one(users, {
    fields: [inspections.performedById],
    references: [users.id],
  }),
  damagePayment: one(payments, {
    fields: [inspections.damagePaymentId],
    references: [payments.id],
  }),
  items: many(inspectionItems),
}));

export const inspectionItemsRelations = relations(inspectionItems, ({ one, many }) => ({
  inspection: one(inspections, {
    fields: [inspectionItems.inspectionId],
    references: [inspections.id],
  }),
  reservationItem: one(reservationItems, {
    fields: [inspectionItems.reservationItemId],
    references: [reservationItems.id],
  }),
  productUnit: one(productUnits, {
    fields: [inspectionItems.productUnitId],
    references: [productUnits.id],
  }),
  fieldValues: many(inspectionFieldValues),
  photos: many(inspectionPhotos),
}));

export const inspectionFieldValuesRelations = relations(inspectionFieldValues, ({ one, many }) => ({
  inspectionItem: one(inspectionItems, {
    fields: [inspectionFieldValues.inspectionItemId],
    references: [inspectionItems.id],
  }),
  templateField: one(inspectionTemplateFields, {
    fields: [inspectionFieldValues.templateFieldId],
    references: [inspectionTemplateFields.id],
  }),
  photos: many(inspectionPhotos),
}));

export const inspectionPhotosRelations = relations(inspectionPhotos, ({ one }) => ({
  inspectionItem: one(inspectionItems, {
    fields: [inspectionPhotos.inspectionItemId],
    references: [inspectionItems.id],
  }),
  fieldValue: one(inspectionFieldValues, {
    fields: [inspectionPhotos.fieldValueId],
    references: [inspectionFieldValues.id],
  }),
}));

// ============================================================================
// API Keys (for the MCP server and the REST API)
// ============================================================================

export type ApiKeyPermissions = {
  reservations: "none" | "read" | "write";
  products: "none" | "read" | "write";
  customers: "none" | "read" | "write";
  categories: "none" | "read" | "write";
  payments: "none" | "read" | "write";
  analytics: "none" | "read";
  settings: "none" | "read" | "write";
  // Domains added with the agent-ready API. Keys created before have none of
  // them, and a missing domain reads as "none" (packages/api platform/permissions).
  online_store?: "none" | "read" | "write";
  integrations?: "none" | "read" | "write";
  team?: "none" | "read" | "write";
  billing?: "none" | "read" | "write";
};

export const apiKeys = mysqlTable(
  "api_keys",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    userId: varchar("user_id", { length: 21 }).notNull(),

    name: varchar("name", { length: 100 }).notNull(),
    keyPrefix: varchar("key_prefix", { length: 12 }).notNull(),
    keyHash: varchar("key_hash", { length: 64 }).notNull(),

    permissions: json("permissions").$type<ApiKeyPermissions>().notNull(),
    /**
     * Controls optional caller confirmations. Money, stock overrides and
     * access removals always require a person's approval; priced credit
     * spending always requires caller confirmation. Only a dashboard session
     * may change this setting.
     */
    confirmSensitive: boolean("confirm_sensitive").default(true).notNull(),

    lastUsedAt: timestamp("last_used_at", { mode: "date" }),
    expiresAt: timestamp("expires_at", { mode: "date" }),
    revokedAt: timestamp("revoked_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("api_keys_store_idx").on(table.storeId),
    keyHashUnique: unique("api_keys_key_hash_unique").on(table.keyHash),
    prefixIdx: index("api_keys_prefix_idx").on(table.keyPrefix),
  }),
);

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  store: one(stores, {
    fields: [apiKeys.storeId],
    references: [stores.id],
  }),
  user: one(users, {
    fields: [apiKeys.userId],
    references: [users.id],
  }),
}));

// ============================================================================
// Agent-ready API: operations, confirmations, rate limits
// ============================================================================

/**
 * One row per write made through the API, whatever the transport (dashboard
 * RPC, OpenAPI, MCP). It is the audit trail ("done by Claude"), the
 * idempotency record (same key + same input replays the stored result) and the
 * receipt an agent reads to know whether an operation happened.
 */
export const apiOperations = mysqlTable(
  "api_operations",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    userId: varchar("user_id", { length: 21 }).notNull(),
    credentialKind: mysqlEnum("credential_kind", ["session", "api_key", "oauth"]).notNull(),
    /** API key or OAuth grant id; null for a dashboard session. */
    credentialId: varchar("credential_id", { length: 64 }),
    /** Verified client name (an OAuth client, an API key's name). */
    clientName: varchar("client_name", { length: 100 }),
    transport: mysqlEnum("transport", ["rpc", "openapi", "mcp"]).notNull(),
    /** Procedure path, e.g. `dashboard.categories.create`. */
    procedure: varchar("procedure", { length: 120 }).notNull(),
    /** Scope of idempotency keys: the credential id, or the user id for a session. */
    actorKey: varchar("actor_key", { length: 64 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 100 }),
    /** SHA-256 of the normalized input. */
    inputHash: char("input_hash", { length: 64 }).notNull(),
    /**
     * `unknown`: the handler returned but its outcome could not be recorded,
     * so whether it committed is not known. Retries are refused until someone
     * reconciles it, rather than risking a second run.
     */
    status: mysqlEnum("status", ["running", "succeeded", "failed", "unknown"]).notNull(),
    /** Main record the operation touched, when it has one. */
    targetId: varchar("target_id", { length: 64 }),
    /**
     * The offline store this write set up: set in the write's own
     * transaction, under the store row's lock, when it was a setup write
     * (packages/api platform/setup-analytics.ts). It commits or rolls back
     * with the write, whatever the record's status says.
     */
    setupStoreId: varchar("setup_store_id", { length: 21 }),
    /**
     * The person's approval this write carried out (`api_handoffs`, kind
     * `operation_approval`): set in the write's own transaction, with the
     * approval's consumption, and only then. Null for every other write.
     */
    approvalId: varchar("approval_id", { length: 21 }),
    result: json("result"),
    error: json("error").$type<{ code: string; message: string }>(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().onUpdateNow().notNull(),
  },
  (table) => ({
    idempotencyUnique: unique("api_operations_idempotency_unique").on(
      table.storeId,
      table.actorKey,
      table.idempotencyKey,
    ),
    storeCreatedIdx: index("api_operations_store_created_idx").on(table.storeId, table.createdAt),
    setupStoreIdx: index("api_operations_setup_store_idx").on(table.setupStoreId),
    approvalIdx: index("api_operations_approval_idx").on(table.approvalId),
  }),
);

/**
 * A preview handed to a caller before a sensitive operation. The caller sends
 * the id back to execute; the row binds it to the actor, the store, the
 * procedure, the exact input and the business state the preview showed, and
 * can be consumed once.
 */
export const apiConfirmations = mysqlTable(
  "api_confirmations",
  {
    /** The confirmation token itself: 32 random bytes, base64url. */
    id: varchar("id", { length: 64 }).primaryKey(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    procedure: varchar("procedure", { length: 120 }).notNull(),
    /** SHA-256 of actor, credential, store, procedure, input and state. */
    bindingHash: char("binding_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
    consumedAt: timestamp("consumed_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    expiresIdx: index("api_confirmations_expires_idx").on(table.expiresAt),
  }),
);

/**
 * The effects of a committed write that must not be lost: a customer's email,
 * a store notification, an analytics event. The write's transaction adds one
 * row per effect and channel with everything it needs (`payload`), so a
 * rollback leaves none and a later edit changes none. The app sends each row
 * once the transaction commits, claiming it first (`claim_token`) so a late
 * sender's outcome never overwrites another's; the cron retries the failed
 * ones with a backoff. Rows of one `ordering_key` run one at a time, in `seq`
 * order. A terminal row is deleted after 30 days; a store's or a customer's
 * rows go with them.
 */
export const apiEffects = mysqlTable(
  "api_effects",
  {
    id: id(),
    /** The order rows were added in. */
    seq: serial("seq"),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    /** The reservation and the customer it is about, when it is one: for purges and checks. */
    reservationId: varchar("reservation_id", { length: 21 }),
    customerId: varchar("customer_id", { length: 21 }),
    /** What to do, e.g. `reservation.customerMessage`; the app maps it to its sender. */
    type: varchar("type", { length: 64 }).notNull(),
    /** Rows of one key (one channel of one reservation's messages) run in `seq` order. */
    orderingKey: varchar("ordering_key", { length: 120 }),
    payload: json("payload").$type<Record<string, unknown>>().notNull(),
    /**
     * `running` while a sender holds it (until `locked_until`); `cancelled`
     * when it had nothing left to do (its store gone, its channel off);
     * `superseded` when newer news replaced it before it went out;
     * `abandoned` past the last attempt, its `next_attempt_at` then the time
     * it was abandoned.
     */
    status: mysqlEnum("status", [
      "pending",
      "running",
      "sent",
      "failed",
      "abandoned",
      "cancelled",
      "superseded",
    ])
      .default("pending")
      .notNull(),
    attempts: int("attempts", { unsigned: true }).default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
    lockedUntil: timestamp("locked_until", { mode: "date", fsp: 3 }),
    /** The current claim: only the sender holding it may record the outcome. */
    claimToken: varchar("claim_token", { length: 32 }),
    lastError: varchar("last_error", { length: 1000 }),
    sentAt: timestamp("sent_at", { mode: "date", fsp: 3 }),
    createdAt: timestamp("created_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
  },
  (table) => ({
    dueIdx: index("api_effects_due_idx").on(table.status, table.nextAttemptAt),
    ageIdx: index("api_effects_age_idx").on(table.status, table.createdAt),
    leaseIdx: index("api_effects_lease_idx").on(table.status, table.lockedUntil),
    orderingIdx: index("api_effects_ordering_idx").on(table.orderingKey, table.seq),
    storeIdx: index("api_effects_store_idx").on(table.storeId, table.createdAt),
    reservationIdx: index("api_effects_reservation_idx").on(table.reservationId),
    customerIdx: index("api_effects_customer_idx").on(table.customerId),
  }),
);

/** Fixed-window counters shared by every app instance, for agent and API calls. */
export const apiRateLimits = mysqlTable("api_rate_limits", {
  key: varchar("key", { length: 191 }).primaryKey(),
  windowStart: bigint("window_start", { mode: "number" }).notNull(),
  count: int("count").notNull(),
});

/**
 * Inbox items a store marked as handled (packages/api services/inbox.ts). An
 * item is one occurrence: its type, its record and when it happened. The row
 * hides that occurrence from the store's inbox for every member and agent; the
 * same record coming back later (a new `occurred_at`) shows again. Deleted with
 * the store, past the retention, or past the store's cap (oldest first).
 */
export const inboxAcknowledgements = mysqlTable(
  "inbox_acknowledgements",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    itemType: varchar("item_type", { length: 40 }).notNull(),
    /** The record the item is about: a reservation, a dispute, an outbox row… */
    recordId: varchar("record_id", { length: 64 }).notNull(),
    occurredAt: timestamp("occurred_at", { mode: "date", fsp: 3 }).notNull(),
    /** Who marked it, and through which connection (null: a dashboard session). */
    userId: varchar("user_id", { length: 21 }).notNull(),
    credentialId: varchar("credential_id", { length: 64 }),
    clientName: varchar("client_name", { length: 100 }),
    createdAt: timestamp("created_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
  },
  (table) => ({
    occurrenceUnique: unique("inbox_acknowledgements_occurrence_unique").on(
      table.storeId,
      table.itemType,
      table.recordId,
      table.occurredAt,
    ),
    // A store's oldest rows go past its cap; every store's past the retention.
    storeCreatedIdx: index("inbox_acknowledgements_store_created_idx").on(
      table.storeId,
      table.createdAt,
    ),
    createdIdx: index("inbox_acknowledgements_created_idx").on(table.createdAt),
  }),
);

/** What a handoff hands the user over to (packages/api contracts/handoffs.ts). */
export type ApiHandoffKind =
  | "stripe_connect_onboarding"
  | "stripe_dashboard"
  | "billing_card_setup"
  | "team_invitation"
  | "operation_approval";

/** What a handoff carries for its page, by kind: the invitation an owner approves. */
export interface ApiHandoffPayload {
  /** The address to invite, normalized (trimmed, lowercase). */
  email: string;
  role: "member";
  /** The address had a Louez account when the agent asked: approving adds them at once. */
  joinsAtOnce: boolean;
}

/**
 * What a step to Stripe's dashboard carries (`stripe_dashboard`), when it opens on one
 * payment: that payment, by its id. A step with none opens the dashboard's home.
 */
export interface ApiStripeDashboardPayload {
  paymentId: string;
}

/**
 * What a person's approval of an operation carries (`operation_approval`,
 * packages/api services/approvals.ts): the request as the agent sent it,
 * the preview Louez showed for it, and the right the action needs.
 */
export interface ApiApprovalPayload {
  /** The procedure's input, exactly as the requesting call sent it. */
  input: unknown;
  /** The preview Louez computed for that call: one sentence and the facts to check. */
  preview: { summary: string; details?: Record<string, unknown> };
  /**
   * What the approval's page shows first, when the branch built one: a
   * headline and typed facts (packages/api `ApprovalDisplay`), read by the
   * page alone, which checks it before it shows it.
   */
  display?: unknown;
  /** The procedure's scope (packages/api `ProcedureScope`): its domain, level and member permission. */
  scope: { domain: string; level: "read" | "write"; role?: string; anyOf?: readonly string[] };
  /** What the branch does (packages/api `Consequence`), as it declared them. */
  consequences: readonly string[];
}

/**
 * A step only the human can take (Stripe identity checks, a billing card),
 * handed over by an agent: a link to its Louez page (`/handoffs/<id>`), which
 * checks who opens it, then sends them to the provider and back. Asking again
 * keeps the link and raises `revision`. Each click on
 * the page starts an attempt, named by `return_state_hash`; the provider's
 * answers only ever change the attempt they belong to. One active
 * handoff (pending or opened) per store, kind and subject: `active_slot` is 1
 * while it is, null after, so the unique key holds only the active one. The
 * subject is empty for a store-wide step (Stripe, the billing card) and names
 * what the step is about otherwise (a team invitation: its address's hash;
 * an operation's approval: the request's identity). An approval is open,
 * and holds its slot, while pending or approved.
 */
export const apiHandoffs = mysqlTable(
  "api_handoffs",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    kind: varchar("kind", { length: 40 }).$type<ApiHandoffKind>().notNull(),
    /** What the step is about within its kind: empty, or a team invitation's address hash. */
    subject: varchar("subject", { length: 64 }).default("").notNull(),
    /** What the page shows and the step acts on, for the kinds that need it. */
    payload: json("payload").$type<
      ApiHandoffPayload | ApiApprovalPayload | ApiStripeDashboardPayload
    >(),
    /** An approval's procedure, by its router path (`dashboard.payments.record`); null for the other kinds. */
    procedure: varchar("procedure", { length: 128 }),
    /**
     * An approval's binding, SHA-256 hex: the user, the credential, the
     * store, the procedure, the exact input and the state its preview showed.
     * A decision names the binding its page showed, and a different one
     * decides nothing. Null for the other kinds.
     */
    bindingHash: varchar("binding_hash", { length: 64 }),
    /**
     * Raised each time the payload or the binding changes (a repeated
     * request, another user starting over): a decision names the revision
     * its page showed, and a different one decides nothing.
     */
    revision: int("revision", { unsigned: true }).default(1).notNull(),
    /**
     * `expired` is not stored: an active handoff past `expires_at` reads as
     * expired. `approved` is an approval a person approved, which the agent
     * has not carried out yet.
     */
    status: mysqlEnum("status", ["pending", "opened", "completed", "failed", "approved"])
      .default("pending")
      .notNull(),
    activeSlot: tinyint("active_slot"),
    /** The user the link is for: only they may open it. */
    userId: varchar("user_id", { length: 21 }).notNull(),
    /** Who asked for it: a session, an API key or an OAuth grant. */
    credentialKind: varchar("credential_kind", { length: 16 }).notNull(),
    credentialId: varchar("credential_id", { length: 64 }),
    clientName: varchar("client_name", { length: 100 }),
    /**
     * SHA-256 of a secret, hex: a link given before links were addressed by id
     * carried it after the id; a new row's secret is given to nobody. Null
     * for an approval, whose link has only ever been its id.
     */
    tokenHash: varchar("token_hash", { length: 64 }),
    linkIssuedAt: timestamp("link_issued_at", { mode: "date", fsp: 3 }).notNull(),
    /**
     * When the step's current state stops working: its link, or an
     * approval's time to decide while pending and to carry it out once
     * approved.
     */
    expiresAt: timestamp("expires_at", { mode: "date", fsp: 3 }).notNull(),
    openedAt: timestamp("opened_at", { mode: "date", fsp: 3 }),
    /** SHA-256 of the state the provider's return must carry, hex; set when the user continues. */
    returnStateHash: varchar("return_state_hash", { length: 64 }),
    /** The provider's id of the current attempt's flow, such as a Checkout Session. */
    providerRef: varchar("provider_ref", { length: 255 }),
    /**
     * The provider-check lease: until then nobody asks the provider about the
     * current attempt again. Dated with the database's clock.
     */
    providerCheckAt: timestamp("provider_check_at", { mode: "date", fsp: 3 }),
    /** Provider checks of the current attempt, for the lease's backoff. */
    providerChecks: int("provider_checks", { unsigned: true }).default(0).notNull(),
    completedAt: timestamp("completed_at", { mode: "date", fsp: 3 }),
    failedAt: timestamp("failed_at", { mode: "date", fsp: 3 }),
    failureCode: varchar("failure_code", { length: 60 }),
    /**
     * What a person decided on the step's page (a team invitation's
     * approval), written once, in the statement that ends the step, and never
     * rewritten. Null until a person decided, for the steps a provider
     * settles, and for a step decided before these columns existed.
     */
    decision: mysqlEnum("decision", ["approved", "refused"]),
    decidedAt: timestamp("decided_at", { mode: "date", fsp: 3 }),
    /** The user who decided: the step's user, signed in on its page. */
    decidedByUserId: varchar("decided_by_user_id", { length: 21 }),
    /** The person's own words with their decision, plain text, if they gave any. */
    decisionReason: varchar("decision_reason", { length: 500 }),
    /**
     * When an approved approval was carried out, and by which operation
     * (`api_operations`, the agent's call): written in that write's own
     * transaction, in the statement that completes the approval, and never
     * after. Null for every other step and state.
     */
    consumedAt: timestamp("consumed_at", { mode: "date", fsp: 3 }),
    consumedOperationId: varchar("consumed_operation_id", { length: 21 }),
    createdAt: timestamp("created_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
  },
  (table) => ({
    activeUnique: unique("api_handoffs_active_unique").on(
      table.storeId,
      table.kind,
      table.subject,
      table.activeSlot,
    ),
    tokenUnique: unique("api_handoffs_token_unique").on(table.tokenHash),
    storeIdx: index("api_handoffs_store_idx").on(table.storeId, table.createdAt),
    // The retention deletes the oldest first.
    updatedIdx: index("api_handoffs_updated_idx").on(table.updatedAt),
    /**
     * A connection's own steps, led by the credential: a revocation ends them
     * through it (packages/api `failCredentialHandoffs`), reading and locking
     * that connection's rows alone, never every row of the table.
     */
    credentialIdx: index("api_handoffs_credential_idx").on(
      table.credentialKind,
      table.credentialId,
      table.storeId,
      table.kind,
      table.createdAt,
    ),
  }),
);

/** What a background job does (packages/api contracts/jobs.ts). */
export type ApiJobKind = "product_image_enhance" | "product_image_remove_background";

/** Why a job failed, as `jobs.get` shows it. */
export interface ApiJobError {
  code: string;
  message: string;
  retryable: boolean;
}

/**
 * Work an API call started and that runs in the background, past the call:
 * an AI photo enhancement or background removal (packages/api
 * platform/jobs.ts). The caller reads it with `jobs.get` until it is done.
 * A runner claims a row with a fresh token and a lease on the database's
 * clock (`locked_until`), as the outbox does; only the token holder records
 * the outcome. One active job per store and `slot_key` (the product and the
 * photo it works on): `active_slot` is 1 while it is queued or running,
 * null after, so the unique key holds the active one only. Deleted 90 days
 * after it ended, and with its store.
 */
export const apiJobs = mysqlTable(
  "api_jobs",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    kind: varchar("kind", { length: 64 }).$type<ApiJobKind>().notNull(),
    /** The record it works on: a product. */
    targetId: varchar("target_id", { length: 21 }).notNull(),
    status: mysqlEnum("status", ["queued", "running", "succeeded", "failed"])
      .default("queued")
      .notNull(),
    /** SHA-256 of what the job works on (the product and the photo), hex. */
    slotKey: varchar("slot_key", { length: 64 }).notNull(),
    activeSlot: tinyint("active_slot"),
    /** What it was started with, frozen: the photo, the price. */
    input: json("input").$type<Record<string, unknown>>().notNull(),
    result: json("result").$type<Record<string, unknown>>(),
    error: json("error").$type<ApiJobError>(),
    attempts: int("attempts", { unsigned: true }).default(0).notNull(),
    /** When a queued job may be taken: the first dispatch's grace, then a retry's wait. */
    nextAttemptAt: timestamp("next_attempt_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
    lockedUntil: timestamp("locked_until", { mode: "date", fsp: 3 }),
    /** The current claim: only the runner holding it may record the outcome. */
    claimToken: varchar("claim_token", { length: 32 }),
    /** The API write that started it (`api_operations.id`). */
    operationId: varchar("operation_id", { length: 21 }),
    /** Who started it: a session, an API key or an OAuth grant. */
    userId: varchar("user_id", { length: 21 }).notNull(),
    credentialKind: varchar("credential_kind", { length: 16 }).notNull(),
    credentialId: varchar("credential_id", { length: 64 }),
    clientName: varchar("client_name", { length: 100 }),
    createdAt: timestamp("created_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
    startedAt: timestamp("started_at", { mode: "date", fsp: 3 }),
    finishedAt: timestamp("finished_at", { mode: "date", fsp: 3 }),
  },
  (table) => ({
    activeUnique: unique("api_jobs_active_unique").on(
      table.storeId,
      table.slotKey,
      table.activeSlot,
    ),
    dueIdx: index("api_jobs_due_idx").on(table.status, table.nextAttemptAt),
    leaseIdx: index("api_jobs_lease_idx").on(table.status, table.lockedUntil),
    storeIdx: index("api_jobs_store_idx").on(table.storeId, table.status, table.finishedAt),
    // The retention deletes the oldest first.
    finishedIdx: index("api_jobs_finished_idx").on(table.finishedAt),
  }),
);

/** Tool bundles an agent connection lists (packages/api platform/meta.ts). */
export type AgentToolBundle =
  | "daily"
  | "catalog"
  | "settings"
  | "integrations"
  | "team"
  | "billing";

/**
 * What a user granted an OAuth client (Claude, ChatGPT…) on the consent
 * screen: which stores, which rights, whether sensitive operations wait for a
 * confirmation, which tool bundles are listed. One per user and client; every
 * call re-reads it, so revoking (deleting) it refuses the next call. Only a
 * dashboard session creates, changes or revokes it.
 */
export const apiAgentGrants = mysqlTable(
  "api_agent_grants",
  {
    id: id(),
    userId: varchar("user_id", { length: 21 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The Better Auth client (`oauth_clients.client_id`); with the user, it names the consent. */
    clientId: varchar("client_id", { length: 255 })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    /** Every store the user is a member of, now and later. Otherwise `api_agent_grant_stores`. */
    allStores: boolean("all_stores").default(false).notNull(),
    /** `read`: read on every domain. `write`: write on every domain, analytics stays read. */
    preset: mysqlEnum("preset", ["read", "write"]).notNull(),
    confirmSensitive: boolean("confirm_sensitive").default(true).notNull(),
    bundles: json("bundles").$type<AgentToolBundle[]>().notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().onUpdateNow().notNull(),
  },
  (table) => [unique("api_agent_grants_user_client_unique").on(table.userId, table.clientId)],
);

/** The stores of a grant that does not cover all of the user's stores. */
export const apiAgentGrantStores = mysqlTable(
  "api_agent_grant_stores",
  {
    grantId: varchar("grant_id", { length: 21 })
      .notNull()
      .references(() => apiAgentGrants.id, { onDelete: "cascade" }),
    storeId: varchar("store_id", { length: 21 })
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.grantId, table.storeId] }),
    index("api_agent_grant_stores_store_idx").on(table.storeId),
  ],
);

export const apiAgentGrantsRelations = relations(apiAgentGrants, ({ one, many }) => ({
  user: one(users, { fields: [apiAgentGrants.userId], references: [users.id] }),
  client: one(oauthClients, {
    fields: [apiAgentGrants.clientId],
    references: [oauthClients.clientId],
  }),
  stores: many(apiAgentGrantStores),
}));

export const apiAgentGrantStoresRelations = relations(apiAgentGrantStores, ({ one }) => ({
  grant: one(apiAgentGrants, {
    fields: [apiAgentGrantStores.grantId],
    references: [apiAgentGrants.id],
  }),
  store: one(stores, { fields: [apiAgentGrantStores.storeId], references: [stores.id] }),
}));

// Web Push device subscriptions. One row per browser/device, owned by a user
// (a user can belong to many stores via store_members; send-time fan-out
// resolves the target devices from store membership, not from storeId here).
export const pushSubscriptions = mysqlTable(
  "push_subscriptions",
  {
    id: id(),
    userId: varchar("user_id", { length: 21 }).notNull(),
    // Optional hint of the store the device subscribed from (not used for routing).
    storeId: varchar("store_id", { length: 21 }),

    endpoint: text("endpoint").notNull(),
    // MySQL cannot UNIQUE a TEXT column, so dedupe on a sha-256 hex of the
    // endpoint (mirrors api_keys.key_hash).
    endpointHash: varchar("endpoint_hash", { length: 64 }).notNull(),
    p256dh: varchar("p256dh", { length: 255 }).notNull(),
    auth: varchar("auth", { length: 255 }).notNull(),
    userAgent: text("user_agent"),

    failureCount: int("failure_count").notNull().default(0),
    lastSuccessAt: timestamp("last_success_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    endpointUnique: unique("push_subscriptions_endpoint_unique").on(table.endpointHash),
    userIdx: index("push_subscriptions_user_idx").on(table.userId),
    storeIdx: index("push_subscriptions_store_idx").on(table.storeId),
  }),
);

export const pushSubscriptionsRelations = relations(pushSubscriptions, ({ one }) => ({
  user: one(users, {
    fields: [pushSubscriptions.userId],
    references: [users.id],
  }),
  store: one(stores, {
    fields: [pushSubscriptions.storeId],
    references: [stores.id],
  }),
}));

/**
 * The Louez app's phones, like web push: one row per user and phone, and a
 * phone gets the events of every store its user belongs to when they go out
 * (the store is never stored here). A token belongs to one row: it moves to
 * another account only on the same installation, for a sign-in at least as
 * recent (packages/api services/native-push-notifications.ts). The row lives
 * as long as the session that registered it: a sign-out or a revoked session
 * deletes it, and the sender skips a session that expired.
 */
export const nativePushTokens = mysqlTable(
  "native_push_tokens",
  {
    id: id(),
    userId: varchar("user_id", { length: 21 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: varchar("session_id", { length: 21 })
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    // Both identifiers are ASCII and case-sensitive, regardless of the database collation.
    token: varbinary("token", { length: 255 }).notNull(),
    installationId: varbinary("installation_id", { length: 64 }).notNull(),
    platform: mysqlEnum("platform", ["ios", "android"]).notNull(),
    deviceName: varchar("device_name", { length: 120 }),
    appVersion: varchar("app_version", { length: 32 }).notNull(),
    locale: varchar("locale", { length: 16 }),
    /** Pushes refused for another reason than an unregistered phone, since the last success. */
    failureCount: int("failure_count").notNull().default(0),
    lastSuccessAt: timestamp("last_success_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
    /** The last registration: a receipt older than it no longer speaks for the phone. */
    registeredAt: timestamp("registered_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().onUpdateNow().notNull(),
  },
  (table) => ({
    tokenUnique: unique("native_push_tokens_token_unique").on(table.token),
    installationUnique: unique("native_push_tokens_user_installation_unique").on(
      table.userId,
      table.installationId,
    ),
    sessionIdx: index("native_push_tokens_session_idx").on(table.sessionId),
  }),
);

/**
 * Expo's tickets of accepted pushes, kept until their receipt is read (a few
 * minutes to a day): a receipt that says the phone is gone removes it
 * (apps/web lib/push/expo.ts).
 */
export const nativePushTickets = mysqlTable(
  "native_push_tickets",
  {
    /** Expo's ticket id. */
    id: varchar("id", { length: 64 }).primaryKey(),
    deviceId: varchar("device_id", { length: 21 })
      .notNull()
      .references(() => nativePushTokens.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
  },
  (table) => ({
    deviceIdx: index("native_push_tickets_device_idx").on(table.deviceId),
    ageIdx: index("native_push_tickets_age_idx").on(table.createdAt),
  }),
);

/**
 * The push providers an outbox row already reached: its retry sends only to
 * the others. Deleted with the row.
 */
export const pushDeliveries = mysqlTable(
  "push_deliveries",
  {
    effectId: varchar("effect_id", { length: 21 })
      .notNull()
      .references(() => apiEffects.id, { onDelete: "cascade" }),
    provider: mysqlEnum("provider", ["browser", "native"]).notNull(),
    createdAt: timestamp("created_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.effectId, table.provider] }),
  }),
);

/**
 * The phones an outbox row's native push reached while another phone still
 * waits for it: the row's retry sends only to the phones not listed here.
 * Deleted with the row.
 */
export const nativePushDeliveries = mysqlTable(
  "native_push_deliveries",
  {
    effectId: varchar("effect_id", { length: 21 })
      .notNull()
      .references(() => apiEffects.id, { onDelete: "cascade" }),
    /** A `native_push_tokens` id; the phone may be gone since. */
    deviceId: varchar("device_id", { length: 21 }).notNull(),
    createdAt: timestamp("created_at", { mode: "date", fsp: 3 }).defaultNow().notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.effectId, table.deviceId] }),
  }),
);

// ============================================================================
// AI Chat
// ============================================================================

export const aiChats = mysqlTable(
  "ai_chats",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    userId: varchar("user_id", { length: 21 }).notNull(),
    title: varchar("title", { length: 255 }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeUserIdx: index("ai_chats_store_user_idx").on(table.storeId, table.userId),
  }),
);

export const aiChatMessages = mysqlTable(
  "ai_chat_messages",
  {
    id: id(),
    chatId: varchar("chat_id", { length: 21 }).notNull(),
    role: mysqlEnum("role", ["user", "assistant", "system", "tool"]).notNull(),
    content: longtext("content"),
    toolInvocations: json("tool_invocations").$type<unknown[]>(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    chatIdx: index("ai_chat_messages_chat_idx").on(table.chatId),
  }),
);

export const aiChatsRelations = relations(aiChats, ({ one, many }) => ({
  store: one(stores, {
    fields: [aiChats.storeId],
    references: [stores.id],
  }),
  user: one(users, {
    fields: [aiChats.userId],
    references: [users.id],
  }),
  messages: many(aiChatMessages),
}));

export const aiChatMessagesRelations = relations(aiChatMessages, ({ one }) => ({
  chat: one(aiChats, {
    fields: [aiChatMessages.chatId],
    references: [aiChats.id],
  }),
}));

// ============================================================================
// AI Advisor (storefront customer-facing assistant)
// ============================================================================

export const aiAdvisorConversations = mysqlTable(
  "ai_advisor_conversations",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    // Linked when a logged-in customer chats; set null if the customer is
    // deleted (conversation is kept, anonymized).
    customerId: varchar("customer_id", { length: 21 }),
    // Set inside the checkout transaction when the conversation converts.
    reservationId: varchar("reservation_id", { length: 21 }),

    // Set by the record_qualification tool once the advisor has verified the
    // customer's constraints against the cart.
    validatedAt: timestamp("validated_at", { mode: "date" }),
    // Cart snapshot (items, quantities, rental period) frozen at validation
    // time, server-derived. Checkout in 'required' mode rejects reservations
    // that do not match it exactly.
    validatedCart: json("validated_cart").$type<AdvisorValidatedCart>(),
    // Facts gathered by the advisor (e.g. vehicle model, licence type).
    collectedData: json("collected_data").$type<Record<string, string>>(),

    // Accrued AI-credit consumption for this conversation, in micro-credits
    // (1 credit = 1_000_000). Capped at 1 credit so a long conversation never
    // costs more than one credit. Only used when the credit layer is enabled.
    accruedCreditsMicro: bigint("accrued_credits_micro", { mode: "number" }).notNull().default(0),

    locale: varchar("locale", { length: 10 }),

    // Channel the conversation happened on. 'web' = storefront chat widget,
    // 'phone' = inbound AI receptionist call. Defaults to 'web' so every
    // existing row keeps its meaning after the migration.
    channel: mysqlEnum("channel", ["web", "phone"]).notNull().default("web"),
    // Phone-only metadata (null for web conversations).
    callerPhone: varchar("caller_phone", { length: 32 }),
    providerCallId: varchar("provider_call_id", { length: 64 }),
    durationSeconds: int("duration_seconds"),
    // Call recording (opt-in per store). Only the provider recording id is
    // stored, never a URL — playback is proxied through the app with the
    // provider credentials, so no recording is ever publicly reachable.
    recordingSid: varchar("recording_sid", { length: 64 }),
    recordingDurationSeconds: int("recording_duration_seconds"),

    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeCreatedIdx: index("ai_advisor_conversations_store_created_idx").on(
      table.storeId,
      table.createdAt,
    ),
    customerIdx: index("ai_advisor_conversations_customer_idx").on(table.customerId),
    // Phone status-callback lookup: resolve a call by its provider id.
    providerCallIdx: index("ai_advisor_conversations_provider_call_idx").on(table.providerCallId),
    // One conversation per reservation (MySQL allows multiple NULLs).
    reservationUnique: unique("ai_advisor_conversations_reservation_unique").on(
      table.reservationId,
    ),
  }),
);

export const aiAdvisorMessages = mysqlTable(
  "ai_advisor_messages",
  {
    id: id(),
    conversationId: varchar("conversation_id", { length: 21 }).notNull(),
    // Denormalized from the conversation so per-store rate limiting is a
    // single indexed count on the hot path (no join per chat request).
    storeId: varchar("store_id", { length: 21 }).notNull(),
    role: mysqlEnum("role", ["user", "assistant", "system", "tool"]).notNull(),
    content: longtext("content"),
    toolInvocations: json("tool_invocations").$type<unknown[]>(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    conversationCreatedIdx: index("ai_advisor_messages_conversation_created_idx").on(
      table.conversationId,
      table.createdAt,
    ),
    storeCreatedIdx: index("ai_advisor_messages_store_created_idx").on(
      table.storeId,
      table.createdAt,
    ),
  }),
);

export const aiAdvisorConversationsRelations = relations(
  aiAdvisorConversations,
  ({ one, many }) => ({
    store: one(stores, {
      fields: [aiAdvisorConversations.storeId],
      references: [stores.id],
    }),
    customer: one(customers, {
      fields: [aiAdvisorConversations.customerId],
      references: [customers.id],
    }),
    reservation: one(reservations, {
      fields: [aiAdvisorConversations.reservationId],
      references: [reservations.id],
    }),
    messages: many(aiAdvisorMessages),
  }),
);

export const aiAdvisorMessagesRelations = relations(aiAdvisorMessages, ({ one }) => ({
  conversation: one(aiAdvisorConversations, {
    fields: [aiAdvisorMessages.conversationId],
    references: [aiAdvisorConversations.id],
  }),
}));

// ============================================================================
// AI advisor credits — prepaid balance + priced consumption ledger
// Micro-credit unit: 1 credit = 1_000_000 micro-credits (integer, no float drift).
// ============================================================================

/**
 * Prepaid AI-credit balance per store (never-resetting). Mirrors `sms_credits`.
 * The monthly INCLUDED allowance (per plan) is separate and DERIVED from the
 * debit ledger, not stored here. Off-session auto-top-up config lives here too.
 */
export const aiCredits = mysqlTable(
  "ai_credits",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull().unique(),

    balanceMicro: bigint("balance_micro", { mode: "number" }).notNull().default(0),
    totalGrantedMicro: bigint("total_granted_micro", { mode: "number" }).notNull().default(0),
    totalPurchasedMicro: bigint("total_purchased_micro", { mode: "number" }).notNull().default(0),
    totalUsedMicro: bigint("total_used_micro", { mode: "number" }).notNull().default(0),

    // Off-session auto-top-up, configured by the merchant.
    autoTopupEnabled: boolean("auto_topup_enabled").notNull().default(false),
    autoTopupThresholdMicro: bigint("auto_topup_threshold_micro", {
      mode: "number",
    }),
    autoTopupCredits: int("auto_topup_credits"),
    autoTopupPriceCents: int("auto_topup_price_cents"),

    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("ai_credits_store_idx").on(table.storeId),
  }),
);

export const aiCreditTransactionType = mysqlEnum("ai_credit_txn_type", [
  "grant", // free welcome allowance
  "topup", // one-off Stripe purchase
  "auto_topup", // off-session auto recharge
  "adjustment", // manual admin correction
]);

export const aiCreditTransactionStatus = mysqlEnum("ai_credit_txn_status", [
  "pending",
  "completed",
  "failed",
]);

/**
 * Ledger of credit ACQUISITIONS (grants + purchases). Mirrors
 * `sms_topup_transactions`, with a UNIQUE `dedupKey` for exactly-once webhook
 * crediting (`checkout:<sessionId>` / `invoice:<id>` / `grant:<storeId>`).
 */
export const aiCreditTransactions = mysqlTable(
  "ai_credit_transactions",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    type: aiCreditTransactionType.notNull(),

    creditsMicro: bigint("credits_micro", { mode: "number" }).notNull(),
    amountCents: int("amount_cents").notNull().default(0),
    currency: varchar("currency", { length: 3 }).notNull().default("eur"),

    dedupKey: varchar("dedup_key", { length: 120 }).unique(),

    stripeSessionId: varchar("stripe_session_id", { length: 255 }),
    stripePaymentIntentId: varchar("stripe_payment_intent_id", { length: 255 }),
    stripeInvoiceId: varchar("stripe_invoice_id", { length: 255 }),

    status: aiCreditTransactionStatus.default("pending").notNull(),

    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    completedAt: timestamp("completed_at", { mode: "date" }),
  },
  (table) => ({
    storeIdx: index("ai_credit_txn_store_idx").on(table.storeId),
    statusIdx: index("ai_credit_txn_status_idx").on(table.status),
    stripeSessionIdx: index("ai_credit_txn_stripe_session_idx").on(table.stripeSessionId),
  }),
);

/**
 * Append-only ledger of credit CONSUMPTION — one row per model run. Idempotent
 * via `dedupKey` (`run:<assistantMessageId>`); amounts are frozen at write time.
 * `costMicroUsd` records the real token cost for audit; the debit is split into
 * `fromMonthlyMicro` (plan's included allowance) and `fromPrepaidMicro` (prepaid
 * balance) so monthly usage this period = SUM(fromMonthlyMicro).
 */
export const aiCreditDebits = mysqlTable(
  "ai_credit_debits",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    // Null for debits not tied to a conversation (e.g. phone-number rental).
    conversationId: varchar("conversation_id", { length: 21 }),
    // What the debit pays for: AI usage (tokens/audio), the monthly rental of
    // the store's provisioned phone number, or one AI product-image enhancement
    // (flat tariff). Keeps cost-vs-billed reporting trivially segmentable per
    // revenue line.
    kind: mysqlEnum("kind", ["usage", "number_rental", "image_enhancement"])
      .notNull()
      .default("usage"),
    // Generated product-image artifact associated with an image debit. Stored
    // as a key (not a deployment-specific public URL) so reads can resolve it
    // through the current storage adapter.
    imageKey: varchar("image_key", { length: 500 }),

    dedupKey: varchar("dedup_key", { length: 120 }).notNull().unique(),

    inputTokens: int("input_tokens").notNull().default(0),
    outputTokens: int("output_tokens").notNull().default(0),
    cachedInputTokens: int("cached_input_tokens").notNull().default(0),
    // Voice channel only: billed audio duration for this debit (telephony +
    // STT + TTS). 0 for text-advisor debits. Priced via AI_VOICE_AUDIO_USD_PER_MIN.
    audioSeconds: int("audio_seconds").notNull().default(0),
    // Frozen real cost in micro-USD (1 USD = 1_000_000), for audit/reporting.
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull().default(0),
    // Total credits debited (micro-credits), after the per-conversation cap.
    debitedMicro: bigint("debited_micro", { mode: "number" }).notNull().default(0),
    // Split of `debitedMicro` across the two pockets.
    fromMonthlyMicro: bigint("from_monthly_micro", { mode: "number" }).notNull().default(0),
    fromPrepaidMicro: bigint("from_prepaid_micro", { mode: "number" }).notNull().default(0),

    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    // Hot path: sum a store's monthly-pocket usage within the period.
    storeCreatedIdx: index("ai_credit_debits_store_created_idx").on(table.storeId, table.createdAt),
    conversationIdx: index("ai_credit_debits_conversation_idx").on(table.conversationId),
  }),
);

export const aiCreditsRelations = relations(aiCredits, ({ one }) => ({
  store: one(stores, {
    fields: [aiCredits.storeId],
    references: [stores.id],
  }),
}));

export const aiCreditTransactionsRelations = relations(aiCreditTransactions, ({ one }) => ({
  store: one(stores, {
    fields: [aiCreditTransactions.storeId],
    references: [stores.id],
  }),
}));

export const aiCreditDebitsRelations = relations(aiCreditDebits, ({ one }) => ({
  store: one(stores, {
    fields: [aiCreditDebits.storeId],
    references: [stores.id],
  }),
  conversation: one(aiAdvisorConversations, {
    fields: [aiCreditDebits.conversationId],
    references: [aiAdvisorConversations.id],
  }),
}));

// ============================================================================
// AI Phone receptionist — inbound number binding
// One phone number → one store. Inbound calls resolve the store by the called
// (`To`) number. The number is provisioned with the telephony provider and its
// voice webhook is pointed at the app; the merchant registers the E.164 here.
// ============================================================================

export const storePhoneNumbers = mysqlTable(
  "store_phone_numbers",
  {
    id: id(),
    storeId: varchar("store_id", { length: 21 }).notNull(),
    // E.164, e.g. '+33123456789'. Globally unique so an inbound `To` maps to
    // exactly one store.
    e164: varchar("e164", { length: 32 }).notNull().unique(),
    // Telephony provider that owns the number (matches VOICE_PROVIDER).
    provider: varchar("provider", { length: 20 }).notNull().default("twilio"),
    // Provider-side identifier (e.g. Twilio phone-number SID), when known.
    providerNumberId: varchar("provider_number_id", { length: 64 }),
    status: mysqlEnum("status", ["active", "pending", "released"]).notNull().default("active"),
    // Monthly rental billing cycle (provisioned numbers only; null for linked
    // numbers, which the merchant pays for directly). The renewal job debits
    // the rental in AI credits each cycle and advances this anchor.
    nextRenewalAt: timestamp("next_renewal_at", { mode: "date" }),
    // Pre-renewal low-balance warning sent for the current cycle (reset on a
    // successful renewal).
    renewalWarnedAt: timestamp("renewal_warned_at", { mode: "date" }),
    // First failed renewal attempt of the current cycle — starts the grace
    // window at the end of which the number is released.
    renewalFailedAt: timestamp("renewal_failed_at", { mode: "date" }),
    // Mid-grace reminder sent (reset on a successful renewal).
    renewalRemindedAt: timestamp("renewal_reminded_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => ({
    storeIdx: index("store_phone_numbers_store_idx").on(table.storeId),
  }),
);

export const storePhoneNumbersRelations = relations(storePhoneNumbers, ({ one }) => ({
  store: one(stores, {
    fields: [storePhoneNumbers.storeId],
    references: [stores.id],
  }),
}));

export { voiceSessionsTable, voiceToolExecutionsTable } from "./schema.voice";
