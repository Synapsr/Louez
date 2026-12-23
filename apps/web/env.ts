import { isLiveVoice } from "@louez/voice/catalog";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

import { env as authEnv } from "@louez/auth/env";
import { env as dbEnv } from "@louez/db/env";
import { env as emailEnv } from "@louez/email/env";
import { env as validationsEnv } from "@louez/validations/env";

import { louezBillingSchema } from "@/lib/billing/mode";
import { louezHostedBySchema } from "@/lib/hosting";
import { louezInstanceNameSchema } from "@/lib/instance-branding";
import { louezSearchIndexingSchema } from "@/lib/search-indexing";
import {
  publicEnvSchema,
  readPublicEnvRuntimeValues,
  selectPublicEnv,
  type PublicEnv,
} from "@/lib/validators/validator.public-env";

// Keep this lookup dynamic so Next.js does not bake the builder's
// SKIP_ENV_VALIDATION=true into the standalone server bundle. The Docker build
// may skip validation because runtime secrets are intentionally unavailable in
// the builder stage; the final container must validate and coerce its own env.
const readRuntimeEnv = (name: string): string | undefined => process.env[name];
const skipEnvValidation = readRuntimeEnv("SKIP_ENV_VALIDATION") === "true";

// A published image must be promotable between environments. Next.js inlines
// static NEXT_PUBLIC_* reads during `next build`, so every runtime-configurable
// public value uses a computed lookup here. The artifact version is the one
// intentional exception: it identifies the build and remains immutable.
const runtimePublicEnv = readPublicEnvRuntimeValues({
  appVersion: process.env.NEXT_PUBLIC_APP_VERSION,
  readEnv: readRuntimeEnv,
});

export const env = createEnv({
  extends: [dbEnv, validationsEnv, authEnv, emailEnv],

  server: {
    // ===== Authentication =====
    MARKETING_WEBSITE_ORIGINS: z
      .string()
      .default("")
      .transform((value) =>
        value
          .split(",")
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .pipe(
        z.array(
          z
            .url({ protocol: /^https?$/ })
            .pipe(z.string().refine((origin) => new URL(origin).origin === origin)),
        ),
      ),
    AUTH_TRUST_HOST: z
      .string()
      .default("false")
      .transform((val) => val === "true"),

    // ===== Storage / S3 (Required for image uploads) =====
    S3_ENDPOINT: z.string().url("S3_ENDPOINT must be a valid URL"),
    S3_REGION: z.string().min(1, "S3_REGION is required"),
    S3_BUCKET: z.string().min(1, "S3_BUCKET is required"),
    S3_ACCESS_KEY_ID: z.string().min(1, "S3_ACCESS_KEY_ID is required"),
    S3_SECRET_ACCESS_KEY: z.string().min(1, "S3_SECRET_ACCESS_KEY is required"),
    // Absolute URL of the public bucket, or an absolute path ("/files") when
    // assets are served same-origin through the app's /files route
    // (standalone deployments with a private object store).
    S3_PUBLIC_URL: z.string().refine((value) => value.startsWith("/") || URL.canParse(value), {
      message: "S3_PUBLIC_URL must be an absolute URL or an absolute path",
    }),

    // ===== Stripe (Optional — online payments & platform billing) =====
    // Online payments go through Stripe Connect, which needs STRIPE_SECRET_KEY and
    // STRIPE_CONNECT_WEBHOOK_SECRET (isConnectConfigured); without them stores take
    // request-mode reservations. STRIPE_WEBHOOK_SECRET and the price ids below serve
    // platform billing only (LOUEZ_BILLING=cloud).
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    STRIPE_CONNECT_WEBHOOK_SECRET: z.string().optional(),

    // Stripe Price IDs: in EUR, with an amount per other currency (currency_options)
    STRIPE_PRICE_PRO_MONTHLY: z.string().optional(),
    STRIPE_PRICE_PRO_YEARLY: z.string().optional(),
    STRIPE_PRICE_ULTRA_MONTHLY: z.string().optional(),
    STRIPE_PRICE_ULTRA_YEARLY: z.string().optional(),

    // The USD prices sold before: they still bill USD subscriptions, and sell in USD
    // while the prices above have no USD amount
    STRIPE_PRICE_PRO_MONTHLY_USD: z.string().optional(),
    STRIPE_PRICE_PRO_YEARLY_USD: z.string().optional(),
    STRIPE_PRICE_ULTRA_MONTHLY_USD: z.string().optional(),
    STRIPE_PRICE_ULTRA_YEARLY_USD: z.string().optional(),

    // ===== SMS (Required for SMS notifications) =====
    SMS_PROVIDER: z.enum(["smspartner", "twilio", "vonage"]).default("smspartner"),
    SMS_DEFAULT_SENDER: z.string().default("Louez"),
    SMS_PARTNER_API_KEY: z.string().optional(),

    // ===== Google Places (Required for address search) =====
    // Optional: without it the address autocomplete degrades to plain input.
    GOOGLE_PLACES_API_KEY: z.string().optional(),
    GOOGLE_PLACES_CACHE_TTL_HOURS: z.coerce.number().int().positive().default(24),

    // ===== Platform Admin (Required) =====
    PLATFORM_ADMIN_EMAILS: z
      .string()
      .default("")
      // A stray comma or space is no address. Read it with getPlatformAdminEmails
      // (@louez/auth/platform-admin): SKIP_ENV_VALIDATION skips this transform.
      .transform((val) =>
        val
          .split(",")
          .map((email) => email.trim())
          .filter(Boolean),
      ),

    // ===== Discord Notifications (Required for platform notifications) =====
    DISCORD_ADMIN_WEBHOOK_URL: z.url("DISCORD_ADMIN_WEBHOOK_URL must be a valid URL").optional(),

    // ===== Web Push (Optional — VAPID keys for push notifications) =====
    // One app-wide keypair. Generate with `npx web-push generate-vapid-keys`.
    // When unset, push is simply unavailable (the channel degrades gracefully).
    VAPID_PRIVATE_KEY: z.string().optional(),
    // Contact subject for the push service (mailto: or https:). Falls back to
    // NEXT_PUBLIC_APP_URL in the sender when unset.
    VAPID_SUBJECT: z.string().optional(),

    // Native push uses Expo independently of the web VAPID keys.
    EXPO_ACCESS_TOKEN: z.string().trim().optional(),
    // The public association routes validate each platform separately.
    NATIVE_APP_IOS_APP_IDS: z.string().trim().optional(),
    NATIVE_APP_ANDROID_PACKAGE: z.string().trim().optional(),
    NATIVE_APP_ANDROID_SHA256: z.string().trim().optional(),

    // ===== Tulip Integrations (Optional) =====
    TULIP_API_KEY: z.string().optional(),
    TULIP_API_BASE_URL: z
      .url("TULIP_API_BASE_URL must be a valid URL")
      .default("https://api.mytulip.io/v2"),
    TULIP_CALENDLY_URL: z.string().url("TULIP_CALENDLY_URL must be a valid URL").optional(),

    // ===== Integrations (Optional until a provider is configured) =====
    INTEGRATION_ENCRYPTION_KEY: z
      .string()
      .regex(
        /^[A-Za-z0-9_-]{43}=$|^[A-Za-z0-9_-]{43}$/,
        "INTEGRATION_ENCRYPTION_KEY must be a base64url-encoded 32-byte key",
      )
      .optional(),
    LEGAL_ARCHIVE_ENCRYPTION_KEY: z
      .string()
      .regex(
        /^[A-Za-z0-9_-]{43}=$|^[A-Za-z0-9_-]{43}$/,
        "LEGAL_ARCHIVE_ENCRYPTION_KEY must be a base64url-encoded 32-byte key",
      )
      .optional(),
    LEGAL_ARCHIVE_FISCAL_YEAR_END: z
      .string()
      .regex(
        /^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/,
        "LEGAL_ARCHIVE_FISCAL_YEAR_END must use MM-DD",
      )
      .refine((value) => {
        const [monthText, dayText] = value.split("-");
        const month = Number(monthText);
        const day = Number(dayText);
        return day <= new Date(Date.UTC(2000, month, 0)).getUTCDate();
      }, "LEGAL_ARCHIVE_FISCAL_YEAR_END must be a valid calendar date")
      .default("12-31"),
    POSTHOG_API_HOST: z
      .url("POSTHOG_API_HOST must be a valid URL")
      .default("https://eu.posthog.com"),
    POSTHOG_PROJECT_ID: z.string().optional(),
    POSTHOG_PERSONAL_API_KEY: z.string().optional(),
    // Server errors to PostHog error tracking (lib/error-tracking.ts), with
    // NEXT_PUBLIC_POSTHOG_KEY and NEXT_PUBLIC_POSTHOG_HOST. On only for "true"
    // or "1", which lib/error-tracking.ts parses: kept raw here, as
    // SKIP_ENV_VALIDATION would hand over the raw string anyway.
    POSTHOG_ERROR_TRACKING_ENABLED: z.string().optional(),
    POSTHOG_ERROR_TRACKING_SAMPLE_RATE: z.coerce.number().min(0).max(1).optional(),
    GLEAP_API_TOKEN: z.string().optional(),
    OPENREPLAY_API_URL: z.url("OPENREPLAY_API_URL must be a valid URL").optional(),
    OPENREPLAY_ORGANIZATION_API_KEY: z.string().optional(),
    GOOGLE_CALENDAR_CLIENT_ID: z.string().optional(),
    GOOGLE_CALENDAR_CLIENT_SECRET: z.string().optional(),
    SUPERPDP_CLIENT_ID: z.string().optional(),
    SUPERPDP_CLIENT_SECRET: z.string().optional(),
    SUPERPDP_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
    SUPERPDP_REDIRECT_URL: z.url("SUPERPDP_REDIRECT_URL must be a valid URL").optional(),

    // ===== Google Ads "account created" conversion (Optional, Louez Cloud only) =====
    // Off unless GOOGLE_ADS_CONVERSIONS_ENABLED is "true" and the three values after it
    // are set: a self-hosted instance sends nothing. Plain strings here, so a wrong value
    // never stops the server: lib/acquisition/google-ads-config.ts checks them and the
    // cron reports why the upload is off. See docs/analytics/lifecycle.md.
    GOOGLE_ADS_CONVERSIONS_ENABLED: z.string().optional(),
    // The Google Ads account that receives the conversion, 10 digits (dashes allowed).
    GOOGLE_ADS_CUSTOMER_ID: z.string().optional(),
    // The id of the "Compte créé" conversion action (type: import from clicks).
    GOOGLE_ADS_ACCOUNT_CREATED_CONVERSION_ACTION_ID: z.string().optional(),
    // The service account's JSON key, raw or base64, for the Data Manager API.
    GOOGLE_DATA_MANAGER_SERVICE_ACCOUNT_KEY: z.string().optional(),
    // Optional: a manager account through which the service account reaches the customer.
    GOOGLE_ADS_LOGIN_CUSTOMER_ID: z.string().optional(),

    // ===== Cron Jobs (Required) =====
    // Optional: cron routes reject requests until it is set.
    CRON_SECRET: z.string().optional(),

    // ===== Marketplace catalog (Optional until the channel is configured) =====
    // Catalog routes reject requests until it is set.
    MARKETPLACE_CATALOG_SECRET: z.string().optional(),
    // Public origin of the Louez Marketplace, used server-side to read the
    // shared product taxonomy. When unset (or unreachable) the sales-channel
    // category mapping editor degrades to free slug input.
    MARKETPLACE_URL: z.url("MARKETPLACE_URL must be a valid URL").optional(),

    // ===== OpenAI plugin directory (Optional) =====
    // The domain-check token OpenAI's plugin portal shows, served as plain text
    // at /.well-known/openai-apps-challenge. Public, not a secret; the route
    // answers 404 while it is unset.
    OPENAI_APPS_CHALLENGE: z.string().optional(),

    // ===== AI Chat Assistant (Optional) =====
    AI_PROVIDER: z.enum(["anthropic", "openai", "google"]).optional(),
    AI_MODEL: z.string().optional(),
    AI_API_KEY: z.string().optional(),
    // Storefront AI advisor: optional cheaper model for public traffic
    // (falls back to AI_MODEL, then the provider default) and a per-store
    // daily message cap protecting token spend.
    AI_ADVISOR_MODEL: z.string().optional(),
    AI_ADVISOR_DAILY_STORE_LIMIT: z.coerce.number().int().min(1).optional(),

    // ===== AI Advisor credits (Optional — cloud commercial layer) =====
    // The whole credit / metering / top-up layer is INERT unless
    // AI_CREDITS_ENABLED === 'true'. Self-host default (unset) → the advisor
    // runs on rate-limits only: no credits, no metering, no billing UI. No
    // commercial value ships in code — token prices, credit value and pack
    // prices ALL live here, so the repo never reveals cost or margin.
    AI_CREDITS_ENABLED: z.string().optional(),
    // Real advisor-model token cost, USD per 1M tokens (metering input only,
    // never surfaced to anyone).
    AI_ADVISOR_INPUT_USD_PER_MTOK: z.coerce.number().min(0).optional(),
    AI_ADVISOR_OUTPUT_USD_PER_MTOK: z.coerce.number().min(0).optional(),
    AI_ADVISOR_CACHED_INPUT_USD_PER_MTOK: z.coerce.number().min(0).optional(),
    // USD cost that equals "1 credit" when metering a conversation. Set it to
    // the typical conversation cost so 1 credit ≈ 1 conversation.
    AI_CREDIT_COST_BASIS_USD: z.coerce.number().positive().optional(),
    // Prepaid credits gifted to a NEW store at account creation.
    FREE_AI_CREDITS: z.coerce.number().int().min(0).max(1_000_000).default(0),
    // Monthly INCLUDED credits per plan slug, JSON e.g. {"pro":200,"ultra":1000}.
    // Injected into the resolved plan at runtime — never hardcoded in plans.ts.
    AI_CREDIT_MONTHLY_INCLUDED: z.string().optional(),
    // Sold credit packs, JSON e.g. [{"credits":100,"priceCents":1200}, ...].
    AI_CREDIT_PACKAGES: z.string().optional(),

    // ===== AI Phone receptionist (Optional — inbound voice channel) =====
    // The whole phone feature is INERT unless AI_PHONE_ENABLED === 'true' AND a
    // voice provider is configured. When off (default), no phone UI is shown and
    // the webhooks return 404. It reuses the AI agent + AI-credit layer, so it
    // uses an OpenAI-enabled worker (and, for billing,
    // AI_CREDITS_ENABLED). No commercial value ships in code — the audio cost
    // basis lives here, like the advisor token prices.
    AI_PHONE_ENABLED: z.string().optional(),
    // Telephony provider serving inbound calls. Only 'twilio' is implemented.
    VOICE_PROVIDER: z.enum(["twilio"]).optional(),
    // Twilio credentials (used to validate inbound webhook signatures and, later,
    // to provision numbers). Shared with a future Twilio SMS provider.
    TWILIO_ACCOUNT_SID: z.string().optional(),
    TWILIO_AUTH_TOKEN: z.string().optional(),
    // Regulatory data required to PROVISION numbers in many countries (e.g. FR):
    // a Twilio Address SID (AD...) and, for stricter countries, a Regulatory
    // Bundle SID (BU...). Created once in the operator's Twilio account and sent
    // with the purchase. Optional — only needed for auto-provisioning.
    TWILIO_ADDRESS_SID: z.string().optional(),
    TWILIO_BUNDLE_SID: z.string().optional(),
    // OpenAI models for audio and delegated store reasoning (independent of AI_PROVIDER).
    AI_PHONE_LIVE_MODEL: z.string().min(1).default("gpt-live-1"),
    AI_PHONE_BACKEND_MODEL: z.string().min(1).default("gpt-5.6-luna"),
    AI_PHONE_INPUT_USD_PER_MTOK: z.coerce.number().min(0).optional(),
    AI_PHONE_OUTPUT_USD_PER_MTOK: z.coerce.number().min(0).optional(),
    AI_PHONE_CACHED_INPUT_USD_PER_MTOK: z.coerce.number().min(0).optional(),
    // Blended real audio cost of the chosen voice stack, USD per MINUTE
    // (telephony inbound + STT + TTS). Metered per call alongside LLM tokens and
    // converted to credits via AI_CREDIT_COST_BASIS_USD. 0/unset ⇒ audio metering
    // off (tokens only). Never surfaced to anyone.
    AI_VOICE_AUDIO_USD_PER_MIN: z.coerce.number().min(0).optional(),
    // Safety cap: a single call never debits more than this many credits.
    // Applies to usage-metered (USD-based) billing; flat per-minute billing is
    // bounded by AI_PHONE_MAX_CALL_SECONDS × AI_PHONE_CREDITS_PER_MINUTE instead.
    AI_PHONE_MAX_CREDITS_PER_CALL: z.coerce.number().int().min(1).default(20),
    // Flat voice tariff: credits billed per STARTED minute of call. When set,
    // it replaces the USD-based conversion for what the store is DEBITED, while
    // the real USD cost (audio + tokens) keeps being recorded on every debit row
    // for cost-vs-billed reporting. Unset ⇒ usage-metered billing as before.
    AI_PHONE_CREDITS_PER_MINUTE: z.coerce.number().min(0).optional(),
    // Monthly rental of a provisioned phone number, in credits. Debited at
    // activation and on each monthly renewal; on failure the store is warned,
    // reminded, then the number is auto-released after a grace window. 0/unset
    // ⇒ numbers are free (self-host default). Linked (BYO) numbers never billed.
    AI_PHONE_NUMBER_RENTAL_CREDITS: z.coerce.number().min(0).optional(),
    // Real monthly cost of a provisioned number in USD (provider rental), frozen
    // on each rental debit row for cost-vs-billed reporting. Never surfaced.
    AI_PHONE_NUMBER_COST_USD_PER_MONTH: z.coerce.number().min(0).optional(),
    // Hard cap on call duration (seconds) to bound cost / toll-fraud blast radius.
    AI_PHONE_MAX_CALL_SECONDS: z.coerce.number().int().min(30).max(3600).default(600),
    // GPT-Live worker origin. No path/query; Twilio connects to /media.
    VOICE_RELAY_WS_URL: z
      .url()
      .refine((value) => {
        const url = new URL(value);
        return (
          url.protocol === "wss:" &&
          url.pathname === "/" &&
          !url.search &&
          !url.hash &&
          !url.username &&
          !url.password
        );
      }, "Expected a wss:// origin")
      .optional(),
    VOICE_RELAY_SIGNING_SECRET: z.string().min(32).optional(),
    AI_PHONE_DEFAULT_VOICE: z.string().refine(isLiveVoice, "Unsupported GPT-Live voice").optional(),

    // ===== Product image processing (Optional — dashboard tools) =====
    // Private rembg service used for direct background removal and after GPT
    // Image enhancement. Keep it on the application network or configure the
    // shared Bearer token below when exposing it publicly.
    AI_IMAGE_BACKGROUND_REMOVAL_URL: z.url().optional(),
    AI_IMAGE_BACKGROUND_REMOVAL_TOKEN: z.string().trim().min(32).optional(),
    // GPT Image enhancement is inert unless an image API key resolves AND the
    // background-removal service above is configured. The dedicated key takes
    // precedence over AI_API_KEY when AI_PROVIDER === 'openai'.
    AI_IMAGE_OPENAI_API_KEY: z.string().optional(),
    // Image-edit model (defaults to gpt-image-2.6-sunburst). Overrides must support the
    // flexible 1600x1200 size and opaque output contract.
    AI_IMAGE_MODEL: z.string().optional(),
    // Render quality asked of GPT Image. Higher = slower and more expensive.
    AI_IMAGE_QUALITY: z.enum(["low", "medium", "high"]).optional(),
    // Flat credits billed per successfully enhanced image when the shared
    // AI-credit layer is active. Explicitly set 0 to make enhancement free.
    AI_IMAGE_ENHANCE_CREDITS: z.coerce.number().min(0).default(2),
    // Flat credits billed per standalone background removal (no GPT Image
    // step). Defaults to 0 = free, so metering it is an explicit operator
    // decision rather than an accident of the shared credit layer.
    AI_IMAGE_BG_REMOVAL_CREDITS: z.coerce.number().min(0).default(0),
    // GPT Image token prices in USD per 1M tokens. Defaults match GPT Image 2.6
    // standard pricing; override all three when using another model or tariff.
    AI_IMAGE_TEXT_INPUT_USD_PER_MTOK: z.coerce.number().min(0).default(5),
    AI_IMAGE_INPUT_USD_PER_MTOK: z.coerce.number().min(0).default(8),
    AI_IMAGE_OUTPUT_USD_PER_MTOK: z.coerce.number().min(0).default(30),
    // Fallback provider cost of ONE enhancement in USD when the provider does
    // not return token usage. 0/unset ⇒ cost unavailable, not necessarily free.
    AI_IMAGE_USD_PER_IMAGE: z.coerce.number().min(0).optional(),
    // Optional conversion used only by the private diagnostics page to compare
    // USD provider cost with EUR credit-pack revenue. No margin is inferred
    // when it is unset, avoiding a stale hardcoded exchange rate.
    AI_IMAGE_USD_TO_EUR_RATE: z.coerce.number().positive().optional(),
    // Persist private originals/intermediate outputs and expose the protected
    // /dev/image-processing comparison page. Always enabled in local development;
    // production/pre-production deployments must explicitly set this to "true".
    AI_IMAGE_DEBUG_ENABLED: z.enum(["true", "false"]).optional(),

    // ===== fromHello (Optional — engagement & growth) =====
    FROMHELLO_API_URL: z.url().optional(),
    FROMHELLO_API_KEY: z.string().optional(),

    // ===== Klibon affiliate program (LOUEZ_BILLING=cloud only) =====
    // The program id from the Klibon dashboard. Set, the sign-in, onboarding and dashboard
    // pages load its tag, and plan Checkouts carry the affiliate's code. Unset: no tag.
    KLIBON_PROGRAM_ID: z.uuid().optional(),

    // ===== Pay-as-you-go offer for new stores (LOUEZ_BILLING=cloud only) =====
    // PAYG_FREE_RESERVATIONS is written onto a NEW store's subscription row when Louez's
    // own billing creates it, with the built-in per-rental ladder. Existing stores pay
    // what their own row says, so changing it only affects stores created afterwards.
    // It is the welcome allowance: while credits remain, a rental's pay-as-you-go
    // commission is waived. Editable per store in admin. Default 15.
    PAYG_FREE_RESERVATIONS: z.coerce.number().int().min(0).max(100_000).default(15),

    // First stores published on reeent receive a lifetime marketplace-fee waiver.
    REEENT_LAUNCH_COHORT_SIZE: z.coerce.number().int().min(0).max(1_000_000).default(1_000),
    // Inert until the updated CGV notice period has elapsed and production opts in.
    MARKETPLACE_DEFAULT_PUBLICATION_ENABLED: z
      .string()
      .default("false")
      .transform((value) => value === "true"),

    // ===== Referral program (LOUEZ_BILLING=cloud only: rewards are billing credits) =====
    // Free reservations granted to the Referrer when a referral qualifies (PAYG referrer;
    // a subscribed referrer gets the equivalent euro invoice credit). Default 30.
    REFERRAL_REFERRER_REWARD: z.coerce.number().int().min(0).max(100_000).default(30),
    // Free reservations gifted to a Referred Store at sign-up (instead of the welcome 15).
    REFERRAL_REFERRED_REWARD: z.coerce.number().int().min(0).max(100_000).default(30),
    // Minimum online payment (in cents) a Referred Store must take to unlock the reward.
    REFERRAL_MIN_QUALIFYING_CENTS: z.coerce.number().int().min(0).max(10_000_000).default(2000),
    // Max rewards a single Referrer can earn per calendar month. 0 = unlimited (launch default).
    REFERRAL_MONTHLY_CAP: z.coerce.number().int().min(0).max(100_000).default(0),
    // Days after a grant during which a refunded/disputed qualifying payment claws it back.
    REFERRAL_CLAWBACK_DAYS: z.coerce.number().int().min(0).max(3650).default(30),

    // ===== Deployment mode =====
    // standalone (default): single store on a single origin — storefront at
    // the root, dashboard under /dashboard. platform: multi-tenant subdomain
    // routing (the cloud). Consumed through lib/deployment.ts, which reads
    // process.env directly so the prebuilt Docker image honors it at runtime.
    LOUEZ_MODE: z.enum(["standalone", "platform"]).optional(),
    // Platform billing: off (default) or cloud. Consumed through lib/billing/mode.ts, which
    // reads process.env at call time like LOUEZ_MODE; validated here at runtime.
    LOUEZ_BILLING: louezBillingSchema,
    // Who hosts this instance, for the storefront legal notice and the dashboard's
    // review prompt. Unset (the default): the operator hosts it, so the notice names
    // no host and the dashboard may ask for a G2 review and a GitHub star. `lumycloud`: Louez Cloud, hosted by
    // LumyCloud; with LOUEZ_BILLING=cloud the server refuses to start without it
    // (lib/billing/startup-check.ts). Consumed through lib/hosting.ts at call time, like
    // LOUEZ_MODE.
    LOUEZ_HOSTED_BY: louezHostedBySchema,
    // Search indexing: on (default) or off, for a staging instance that must stay out of
    // search results. Consumed through lib/search-indexing.ts at call time, like
    // LOUEZ_MODE.
    LOUEZ_SEARCH_INDEXING: louezSearchIndexingSchema,
    // Instance name, for a single-company instance: browser titles before a store is
    // chosen and the installed app's name. Unset (the default): Louez.io and Louez.
    // Consumed through lib/instance-branding.ts at call time, like LOUEZ_MODE.
    LOUEZ_INSTANCE_NAME: louezInstanceNameSchema,
    // The private billing service (louez-billing docs/api, README §4.3 and §12). Ignored
    // unless LOUEZ_BILLING=cloud and BILLING_SERVICE_URL are both set; then
    // lib/billing-sync/config.ts checks them and the server refuses to start when one is
    // wrong (instrumentation.ts). Plain strings here, so a self-hosted instance never
    // fails on them.
    BILLING_SERVICE_URL: z.string().optional(),
    BILLING_PLAN_OFFERS: z.enum(["true", "false", ""]).optional(),
    BILLING_EXTRA_FEATURES: z.enum(["true", "false", ""]).optional(),
    BILLING_CREDIT_GRANTS: z.enum(["true", "false", ""]).optional(),
    // JSON {"<kid>": "<secret>"}: request secrets (kids start with louez-req-).
    BILLING_OUTBOUND_KEYS: z.string().optional(),
    BILLING_OUTBOUND_ACTIVE_KID: z.string().optional(),
    // JSON {"<kid>": "<secret>"}: response secrets Louez accepts (kids start with billing-res-).
    BILLING_RESPONSE_KEYS: z.string().optional(),
    // Stores created at or after this ISO instant are new (README §8.3, Q26).
    BILLING_NEW_STORES_FROM: z.string().optional(),

    // ===== Development =====
    AUTO_DB_SETUP: z
      .string()
      .default("false")
      .transform((val) => val === "true"),
    PREVIEW_STORE_SLUG: z.string().default(""),
    // Where storefronts open in server-built URLs (redirects, e-mails, links),
    // `{slug}` standing for the store's slug (lib/storefront-url.ts). Empty: the
    // usual `{slug}.{NEXT_PUBLIC_APP_DOMAIN}`. For a preview whose storefronts sit
    // behind another host scheme, such as a tunnel.
    STOREFRONT_URL_TEMPLATE: z.string().default(""),
  },

  client: publicEnvSchema.shape,

  runtimeEnv: {
    // Server
    AUTH_TRUST_HOST: process.env.AUTH_TRUST_HOST,
    MARKETING_WEBSITE_ORIGINS: process.env.MARKETING_WEBSITE_ORIGINS,
    S3_ENDPOINT: process.env.S3_ENDPOINT,
    S3_REGION: process.env.S3_REGION,
    S3_BUCKET: process.env.S3_BUCKET,
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY,
    S3_PUBLIC_URL: process.env.S3_PUBLIC_URL,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_CONNECT_WEBHOOK_SECRET: process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
    STRIPE_PRICE_PRO_MONTHLY: process.env.STRIPE_PRICE_PRO_MONTHLY,
    STRIPE_PRICE_PRO_YEARLY: process.env.STRIPE_PRICE_PRO_YEARLY,
    STRIPE_PRICE_ULTRA_MONTHLY: process.env.STRIPE_PRICE_ULTRA_MONTHLY,
    STRIPE_PRICE_ULTRA_YEARLY: process.env.STRIPE_PRICE_ULTRA_YEARLY,
    STRIPE_PRICE_PRO_MONTHLY_USD: process.env.STRIPE_PRICE_PRO_MONTHLY_USD,
    STRIPE_PRICE_PRO_YEARLY_USD: process.env.STRIPE_PRICE_PRO_YEARLY_USD,
    STRIPE_PRICE_ULTRA_MONTHLY_USD: process.env.STRIPE_PRICE_ULTRA_MONTHLY_USD,
    STRIPE_PRICE_ULTRA_YEARLY_USD: process.env.STRIPE_PRICE_ULTRA_YEARLY_USD,
    SMS_PROVIDER: process.env.SMS_PROVIDER,
    SMS_DEFAULT_SENDER: process.env.SMS_DEFAULT_SENDER,
    SMS_PARTNER_API_KEY: process.env.SMS_PARTNER_API_KEY,
    GOOGLE_PLACES_API_KEY: process.env.GOOGLE_PLACES_API_KEY,
    GOOGLE_PLACES_CACHE_TTL_HOURS: process.env.GOOGLE_PLACES_CACHE_TTL_HOURS,
    PLATFORM_ADMIN_EMAILS: process.env.PLATFORM_ADMIN_EMAILS,
    DISCORD_ADMIN_WEBHOOK_URL: process.env.DISCORD_ADMIN_WEBHOOK_URL,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
    EXPO_ACCESS_TOKEN: process.env.EXPO_ACCESS_TOKEN,
    NATIVE_APP_IOS_APP_IDS: process.env.NATIVE_APP_IOS_APP_IDS,
    NATIVE_APP_ANDROID_PACKAGE: process.env.NATIVE_APP_ANDROID_PACKAGE,
    NATIVE_APP_ANDROID_SHA256: process.env.NATIVE_APP_ANDROID_SHA256,
    TULIP_API_BASE_URL: process.env.TULIP_API_BASE_URL,
    TULIP_API_KEY: process.env.TULIP_API_KEY,
    TULIP_CALENDLY_URL: process.env.TULIP_CALENDLY_URL,
    INTEGRATION_ENCRYPTION_KEY: process.env.INTEGRATION_ENCRYPTION_KEY,
    LEGAL_ARCHIVE_ENCRYPTION_KEY: process.env.LEGAL_ARCHIVE_ENCRYPTION_KEY,
    LEGAL_ARCHIVE_FISCAL_YEAR_END: process.env.LEGAL_ARCHIVE_FISCAL_YEAR_END,
    POSTHOG_API_HOST: process.env.POSTHOG_API_HOST,
    POSTHOG_PROJECT_ID: process.env.POSTHOG_PROJECT_ID,
    POSTHOG_PERSONAL_API_KEY: process.env.POSTHOG_PERSONAL_API_KEY,
    POSTHOG_ERROR_TRACKING_ENABLED: process.env.POSTHOG_ERROR_TRACKING_ENABLED,
    POSTHOG_ERROR_TRACKING_SAMPLE_RATE: process.env.POSTHOG_ERROR_TRACKING_SAMPLE_RATE,
    GLEAP_API_TOKEN: process.env.GLEAP_API_TOKEN,
    OPENREPLAY_API_URL: process.env.OPENREPLAY_API_URL,
    OPENREPLAY_ORGANIZATION_API_KEY: process.env.OPENREPLAY_ORGANIZATION_API_KEY,
    GOOGLE_CALENDAR_CLIENT_ID: process.env.GOOGLE_CALENDAR_CLIENT_ID,
    GOOGLE_CALENDAR_CLIENT_SECRET: process.env.GOOGLE_CALENDAR_CLIENT_SECRET,
    SUPERPDP_CLIENT_ID: process.env.SUPERPDP_CLIENT_ID,
    SUPERPDP_CLIENT_SECRET: process.env.SUPERPDP_CLIENT_SECRET,
    SUPERPDP_ENVIRONMENT: process.env.SUPERPDP_ENVIRONMENT,
    SUPERPDP_REDIRECT_URL: process.env.SUPERPDP_REDIRECT_URL,
    GOOGLE_ADS_CONVERSIONS_ENABLED: process.env.GOOGLE_ADS_CONVERSIONS_ENABLED,
    GOOGLE_ADS_CUSTOMER_ID: process.env.GOOGLE_ADS_CUSTOMER_ID,
    GOOGLE_ADS_ACCOUNT_CREATED_CONVERSION_ACTION_ID:
      process.env.GOOGLE_ADS_ACCOUNT_CREATED_CONVERSION_ACTION_ID,
    GOOGLE_DATA_MANAGER_SERVICE_ACCOUNT_KEY: process.env.GOOGLE_DATA_MANAGER_SERVICE_ACCOUNT_KEY,
    GOOGLE_ADS_LOGIN_CUSTOMER_ID: process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID,
    CRON_SECRET: process.env.CRON_SECRET,
    MARKETPLACE_CATALOG_SECRET: process.env.MARKETPLACE_CATALOG_SECRET,
    MARKETPLACE_URL: process.env.MARKETPLACE_URL,
    OPENAI_APPS_CHALLENGE: process.env.OPENAI_APPS_CHALLENGE,
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_MODEL: process.env.AI_MODEL,
    AI_API_KEY: process.env.AI_API_KEY,
    AI_ADVISOR_MODEL: process.env.AI_ADVISOR_MODEL,
    AI_ADVISOR_DAILY_STORE_LIMIT: process.env.AI_ADVISOR_DAILY_STORE_LIMIT,
    AI_CREDITS_ENABLED: process.env.AI_CREDITS_ENABLED,
    AI_ADVISOR_INPUT_USD_PER_MTOK: process.env.AI_ADVISOR_INPUT_USD_PER_MTOK,
    AI_ADVISOR_OUTPUT_USD_PER_MTOK: process.env.AI_ADVISOR_OUTPUT_USD_PER_MTOK,
    AI_ADVISOR_CACHED_INPUT_USD_PER_MTOK: process.env.AI_ADVISOR_CACHED_INPUT_USD_PER_MTOK,
    AI_CREDIT_COST_BASIS_USD: process.env.AI_CREDIT_COST_BASIS_USD,
    FREE_AI_CREDITS: process.env.FREE_AI_CREDITS,
    AI_CREDIT_MONTHLY_INCLUDED: process.env.AI_CREDIT_MONTHLY_INCLUDED,
    AI_CREDIT_PACKAGES: process.env.AI_CREDIT_PACKAGES,
    AI_PHONE_ENABLED: process.env.AI_PHONE_ENABLED,
    AI_PHONE_LIVE_MODEL: process.env.AI_PHONE_LIVE_MODEL,
    AI_PHONE_BACKEND_MODEL: process.env.AI_PHONE_BACKEND_MODEL,
    AI_PHONE_INPUT_USD_PER_MTOK: process.env.AI_PHONE_INPUT_USD_PER_MTOK,
    AI_PHONE_OUTPUT_USD_PER_MTOK: process.env.AI_PHONE_OUTPUT_USD_PER_MTOK,
    AI_PHONE_CACHED_INPUT_USD_PER_MTOK: process.env.AI_PHONE_CACHED_INPUT_USD_PER_MTOK,
    VOICE_PROVIDER: process.env.VOICE_PROVIDER,
    TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
    TWILIO_ADDRESS_SID: process.env.TWILIO_ADDRESS_SID,
    TWILIO_BUNDLE_SID: process.env.TWILIO_BUNDLE_SID,
    AI_VOICE_AUDIO_USD_PER_MIN: process.env.AI_VOICE_AUDIO_USD_PER_MIN,
    AI_PHONE_MAX_CREDITS_PER_CALL: process.env.AI_PHONE_MAX_CREDITS_PER_CALL,
    AI_PHONE_CREDITS_PER_MINUTE: process.env.AI_PHONE_CREDITS_PER_MINUTE,
    AI_PHONE_NUMBER_RENTAL_CREDITS: process.env.AI_PHONE_NUMBER_RENTAL_CREDITS,
    AI_PHONE_NUMBER_COST_USD_PER_MONTH: process.env.AI_PHONE_NUMBER_COST_USD_PER_MONTH,
    AI_PHONE_MAX_CALL_SECONDS: process.env.AI_PHONE_MAX_CALL_SECONDS,
    VOICE_RELAY_WS_URL: process.env.VOICE_RELAY_WS_URL,
    VOICE_RELAY_SIGNING_SECRET: process.env.VOICE_RELAY_SIGNING_SECRET,
    AI_PHONE_DEFAULT_VOICE: process.env.AI_PHONE_DEFAULT_VOICE,
    AI_IMAGE_BACKGROUND_REMOVAL_URL: process.env.AI_IMAGE_BACKGROUND_REMOVAL_URL,
    AI_IMAGE_BACKGROUND_REMOVAL_TOKEN: process.env.AI_IMAGE_BACKGROUND_REMOVAL_TOKEN,
    AI_IMAGE_OPENAI_API_KEY: process.env.AI_IMAGE_OPENAI_API_KEY,
    AI_IMAGE_MODEL: process.env.AI_IMAGE_MODEL,
    AI_IMAGE_QUALITY: process.env.AI_IMAGE_QUALITY,
    AI_IMAGE_ENHANCE_CREDITS: process.env.AI_IMAGE_ENHANCE_CREDITS,
    AI_IMAGE_BG_REMOVAL_CREDITS: process.env.AI_IMAGE_BG_REMOVAL_CREDITS,
    AI_IMAGE_TEXT_INPUT_USD_PER_MTOK: process.env.AI_IMAGE_TEXT_INPUT_USD_PER_MTOK,
    AI_IMAGE_INPUT_USD_PER_MTOK: process.env.AI_IMAGE_INPUT_USD_PER_MTOK,
    AI_IMAGE_OUTPUT_USD_PER_MTOK: process.env.AI_IMAGE_OUTPUT_USD_PER_MTOK,
    AI_IMAGE_USD_PER_IMAGE: process.env.AI_IMAGE_USD_PER_IMAGE,
    AI_IMAGE_USD_TO_EUR_RATE: process.env.AI_IMAGE_USD_TO_EUR_RATE,
    AI_IMAGE_DEBUG_ENABLED: process.env.AI_IMAGE_DEBUG_ENABLED,
    FROMHELLO_API_URL: process.env.FROMHELLO_API_URL,
    FROMHELLO_API_KEY: process.env.FROMHELLO_API_KEY,
    KLIBON_PROGRAM_ID: process.env.KLIBON_PROGRAM_ID,
    LOUEZ_MODE: process.env.LOUEZ_MODE,
    LOUEZ_BILLING: process.env.LOUEZ_BILLING,
    LOUEZ_HOSTED_BY: process.env.LOUEZ_HOSTED_BY,
    LOUEZ_SEARCH_INDEXING: process.env.LOUEZ_SEARCH_INDEXING,
    LOUEZ_INSTANCE_NAME: process.env.LOUEZ_INSTANCE_NAME,
    BILLING_SERVICE_URL: process.env.BILLING_SERVICE_URL,
    BILLING_PLAN_OFFERS: process.env.BILLING_PLAN_OFFERS,
    BILLING_EXTRA_FEATURES: process.env.BILLING_EXTRA_FEATURES,
    BILLING_CREDIT_GRANTS: process.env.BILLING_CREDIT_GRANTS,
    BILLING_OUTBOUND_KEYS: process.env.BILLING_OUTBOUND_KEYS,
    BILLING_OUTBOUND_ACTIVE_KID: process.env.BILLING_OUTBOUND_ACTIVE_KID,
    BILLING_RESPONSE_KEYS: process.env.BILLING_RESPONSE_KEYS,
    BILLING_NEW_STORES_FROM: process.env.BILLING_NEW_STORES_FROM,
    AUTO_DB_SETUP: process.env.AUTO_DB_SETUP,
    PREVIEW_STORE_SLUG: process.env.PREVIEW_STORE_SLUG,
    STOREFRONT_URL_TEMPLATE: process.env.STOREFRONT_URL_TEMPLATE,
    PAYG_FREE_RESERVATIONS: process.env.PAYG_FREE_RESERVATIONS,
    REEENT_LAUNCH_COHORT_SIZE: process.env.REEENT_LAUNCH_COHORT_SIZE,
    MARKETPLACE_DEFAULT_PUBLICATION_ENABLED: process.env.MARKETPLACE_DEFAULT_PUBLICATION_ENABLED,
    REFERRAL_REFERRER_REWARD: process.env.REFERRAL_REFERRER_REWARD,
    REFERRAL_REFERRED_REWARD: process.env.REFERRAL_REFERRED_REWARD,
    REFERRAL_MIN_QUALIFYING_CENTS: process.env.REFERRAL_MIN_QUALIFYING_CENTS,
    REFERRAL_MONTHLY_CAP: process.env.REFERRAL_MONTHLY_CAP,
    REFERRAL_CLAWBACK_DAYS: process.env.REFERRAL_CLAWBACK_DAYS,

    // Public values are validated on the server, then passed to the browser by
    // PublicEnvProvider. Client modules never read process.env directly.
    ...runtimePublicEnv,
  },

  skipValidation: skipEnvValidation,
  emptyStringAsUndefined: true,
});

export const getPublicEnv = (): PublicEnv => selectPublicEnv(env);
