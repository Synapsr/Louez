import { supplementalMessages } from "@louez/email/messages";
import { headers } from "next/headers";

import { betterAuth } from "better-auth";
import { passkey } from "@better-auth/passkey";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { toNextJsHandler } from "better-auth/next-js";
import { emailOTP, lastLoginMethod, magicLink } from "better-auth/plugins";
import { and, eq, gt } from "drizzle-orm";
import { nanoid } from "nanoid";
import { render } from "@react-email/render";

import { authOriginOptions, trustedOriginCheck } from "./trusted-origins";

import { db } from "@louez/db";
import * as schema from "@louez/db";
import { env as dbEnv } from "@louez/db/env";
import {
  DeleteAccountEmail,
  getDeleteAccountEmailSubject,
  getOtpEmailSubject,
  isEmailConfigured,
  MagicLinkEmail,
  OTPEmail,
  sendEmail,
} from "@louez/email";

import {
  buildAccountDeletionConfirmationFragment,
  getAccountDeletionReasonFromRequest,
  type AccountDeletionReason,
} from "./account-deletion";
import { accountDeletionRequestBefore } from "./account-deletion-request";
import { env } from "./env";
import { shouldRememberLoginMethod } from "./last-login-method";
import { sendPasswordChangedNotice } from "./password-notice";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./password-policy";
import { authIpAddressOptions, authRateLimitOptionsBehind } from "./rate-limit";
import { getLocaleFromHeaders } from "./request-locale";
import { currentGrantId, isGrantActive } from "./grant-lineage";
import { authTables } from "./tables";
import {
  AUTH_DISABLED_PATHS,
  answerOAuthConsent,
  createAccessTokenVerifier,
  mcpOAuthEndpoints,
  mcpOAuthPlugins,
  readOAuthConsentQuery,
  type OAuthConsentRequest,
} from "./oauth";
import { createPasskeyOptions, passkeyBefore, passkeyOrigin } from "./passkey";
import {
  closePasswordReset,
  confirmPasswordSignIn,
  mustChangePasswordField,
  readSessionAccess,
  temporaryPasswordAfter,
  temporaryPasswordBefore,
} from "./temporary-password";

// Standalone (self-host) deployments make email + password the primary
// sign-in so the first owner can create an account with zero external
// services. The cloud sets LOUEZ_MODE=platform: accounts are created by e-mail
// code or Google, and a password is an optional extra added afterwards.
// Read from process.env directly — this package has no dependency on the
// app's env schema, and the value must be a pure runtime concern.
const isStandaloneMode = process.env.LOUEZ_MODE !== "platform";

const hasGoogleAuth = Boolean(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET);

// ============================================================================
// Types
// ============================================================================

export interface AuthSession {
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  };
  expires: string;
  /** The session row's id (never its token): what lives only as long as the session keys on it. */
  sessionId: string;
}

const subjectTranslations: Record<string, string> = {
  fr: "Connexion à votre compte Louez",
  en: "Sign in to your Louez account",
  de: "Anmeldung bei Ihrem Louez-Konto",
  es: "Iniciar sesion en su cuenta Louez",
  it: "Accedi al tuo account Louez",
  nl: "Inloggen op uw Louez-account",
  pl: "Zaloguj sie do konta Louez",
  pt: "Entrar na sua conta Louez",
  zh: supplementalMessages.zh.index_subjectTranslations,
  ja: supplementalMessages.ja.index_subjectTranslations,
  ru: supplementalMessages.ru.index_subjectTranslations,
  id: supplementalMessages.id.index_subjectTranslations,
  ko: supplementalMessages.ko.index_subjectTranslations,
};

// ============================================================================
// Session hook (optional, set by app for notifications etc.)
// ============================================================================

export interface SessionCreatedEvent {
  userId: string;
  /**
   * better-auth endpoint that created the session (`/sign-in/email`,
   * `/callback/:id`, …) — how the app tells a password sign-in from an e-mail
   * code. Null when the session was created outside a request.
   */
  path: string | null;
}

let _sessionHook: ((session: SessionCreatedEvent) => Promise<void>) | null = null;
/**
 * What the user-created hook gets: the new user, and the headers of the request that
 * created it (the e-mail code's verification, the Google callback…), null for an
 * account created without one.
 */
export interface UserCreatedEvent {
  userId: string;
  headers: Headers | null;
  /** better-auth endpoint that created the user (`/sign-in/email-otp`, `/callback/:id`…), null outside a request. */
  path: string | null;
}

let _userCreatedHook: ((user: UserCreatedEvent) => Promise<void>) | null = null;
let _userDeleteRequestHook: ((user: { userId: string }) => Promise<void>) | null = null;
let _userDeleteHook:
  | ((user: {
      userId: string;
      reason: AccountDeletionReason | null;
    }) => Promise<{ status: "deleted" } | { status: "blocked"; reason: "shared-store" }>)
  | null = null;

export function setSessionHook(hook: (session: SessionCreatedEvent) => Promise<void>) {
  _sessionHook = hook;
}

export function setUserCreatedHook(hook: (user: UserCreatedEvent) => Promise<void>) {
  _userCreatedHook = hook;
}

export function setUserDeleteHook(
  hook: (user: {
    userId: string;
    reason: AccountDeletionReason | null;
  }) => Promise<{ status: "deleted" } | { status: "blocked"; reason: "shared-store" }>,
) {
  _userDeleteHook = hook;
}

export function setUserDeleteRequestHook(hook: (user: { userId: string }) => Promise<void>) {
  _userDeleteRequestHook = hook;
}

const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 90;
const SESSION_REFRESH_INTERVAL_SECONDS = 60 * 60 * 24;
const SESSION_COOKIE_CACHE_SECONDS = 5 * 60;
const PROD_DATABASE_SUFFIX = "ep5.lumy.cloud:6053/louez";
const DEV_DATABASE_SUFFIX = "ep5.lumy.cloud:6984/louez";
const AUTH_COOKIE_PREFIX = dbEnv.DATABASE_URL.endsWith(PROD_DATABASE_SUFFIX)
  ? "louez-prod"
  : dbEnv.DATABASE_URL.endsWith(DEV_DATABASE_SUFFIX)
    ? "louez-dev"
    : "better-auth";

/**
 * The method of the last successful sign-in on this browser (google, passkey, email-otp, email),
 * written by Better Auth's lastLoginMethod plugin with the session cookie. Not httpOnly, 30 days,
 * the method name only: the sign-in page reads it on the server to open on that method.
 */
export const LAST_LOGIN_METHOD_COOKIE = `${AUTH_COOKIE_PREFIX}.last_used_login_method`;

/** AUTH_URL's origin: the only one where a passkey ceremony can succeed (./passkey.ts). */
export const PASSKEY_ORIGIN = passkeyOrigin(env.AUTH_URL);

const isDevelopment = env.NODE_ENV === "development";

/** Where Better Auth takes its base URL and trusted origins from (./trusted-origins.ts). */
const authOrigins = authOriginOptions({ authUrl: env.AUTH_URL, development: isDevelopment });

/**
 * OAuth for MCP clients, on AUTH_URL's origin (./oauth.ts). Null on a
 * self-hosted instance served over plain HTTP: API keys only there.
 */
export const mcpOAuth = mcpOAuthEndpoints(env.AUTH_URL);

// ============================================================================
// Auth instance (direct — no factory/singleton)
// ============================================================================

export const authInstance = betterAuth({
  basePath: "/api/auth",
  secret: env.AUTH_SECRET,
  ...authOrigins,

  database: drizzleAdapter(db, {
    provider: "mysql",
    schema: authTables,
  }),

  // The session JWT and the OAuth consent endpoints (oauth.ts).
  disabledPaths: AUTH_DISABLED_PATHS,

  advanced: {
    cookiePrefix: AUTH_COOKIE_PREFIX,
    database: {
      generateId: () => nanoid(),
    },
    ipAddress: authIpAddressOptions,
    // Better Auth 1.7 reads the request host from `Host` only. Localify
    // forwards the public host in X-Forwarded-Host, which the dynamic base URL
    // of development needs; production has a fixed base URL.
    trustedProxyHeaders: isDevelopment,
  },

  rateLimit: authRateLimitOptionsBehind(env.TRUSTED_PROXY),

  session: {
    expiresIn: SESSION_DURATION_SECONDS,
    updateAge: SESSION_REFRESH_INTERVAL_SECONDS,
    cookieCache: {
      enabled: true,
      maxAge: SESSION_COOKIE_CACHE_SECONDS,
    },
  },

  account: {
    accountLinking: {
      enabled: true,
    },
  },

  user: {
    additionalFields: mustChangePasswordField,
    deleteUser: {
      enabled: true,
      beforeDelete: async (user, request) => {
        if (!_userDeleteHook) {
          throw new APIError("INTERNAL_SERVER_ERROR", {
            message: "Account deletion service is unavailable",
            code: "ACCOUNT_DELETION_UNAVAILABLE",
          });
        }

        const result = await _userDeleteHook({
          userId: user.id,
          reason: getAccountDeletionReasonFromRequest(request),
        });
        if (result.status === "blocked") {
          throw new APIError("CONFLICT", {
            message: "A shared store blocks account deletion",
            code: "ACCOUNT_DELETION_BLOCKED",
          });
        }
      },
      ...(isStandaloneMode
        ? {}
        : {
            sendDeleteAccountVerification: async (
              { user, token }: { user: { id: string; email: string }; token: string },
              request?: Request,
            ) => {
              // The checks that can refuse this request run in hooks.before:
              // an error thrown here never reaches the client.
              const locale = getLocaleFromHeaders(
                request ? new Headers(request.headers) : new Headers(),
              );
              const reason = getAccountDeletionReasonFromRequest(request);
              const fragment = buildAccountDeletionConfirmationFragment(token, reason);
              const confirmationUrl = `${env.AUTH_URL}/account/delete/confirm#${fragment}`;
              const html = await render(DeleteAccountEmail({ url: confirmationUrl, locale }));
              await sendEmail({
                to: user.email,
                subject: getDeleteAccountEmailSubject(locale),
                html,
                devPreviewUrl: confirmationUrl,
              });
            },
          }),
    },
  },

  // Only register Google when credentials exist — better-auth would otherwise
  // expose a sign-in path that errors at the provider handshake.
  socialProviders: hasGoogleAuth
    ? {
        google: {
          clientId: env.AUTH_GOOGLE_ID as string,
          clientSecret: env.AUTH_GOOGLE_SECRET as string,
        },
      }
    : {},

  emailAndPassword: {
    enabled: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
    // Forgot password runs on an e-mail code (emailOTP plugin below), never on
    // a link. A reset signs every device out, the requester's included.
    revokeSessionsOnPasswordReset: true,
    onPasswordReset: async ({ user }, request) => {
      // The reset proved the mailbox: a temporary password it replaces is
      // gone, and every session too, now that the new password is written
      // (./temporary-password.ts).
      await closePasswordReset(user.id);
      await sendPasswordChangedNotice({
        email: user.email,
        event: "reset",
        locale: getLocaleFromHeaders(request ? new Headers(request.headers) : new Headers()),
      });
    },
    // On the cloud a password is only ever added to an account that already
    // proved its e-mail (code or Google). Leaving /sign-up/email open there
    // would be a public registration that verifies nothing.
    ...(isStandaloneMode ? {} : { disableSignUp: true }),
  },

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // First: a session still on a temporary password goes no further
      // (./temporary-password.ts).
      await temporaryPasswordBefore(ctx);
      await passkeyBefore(ctx);
      // A deletion request is refused here, before the route answers: see
      // account-deletion-request.ts for why the e-mail sender cannot do it.
      if (!isStandaloneMode) {
        await accountDeletionRequestBefore(ctx, {
          requestHook: _userDeleteRequestHook,
          emailConfigured: isEmailConfigured(),
        });
      }
      if (ctx.path !== "/change-password") return;
      // Changing a password always signs the other devices out, whatever the
      // caller sent: the flag is not left to the client's good will.
      return {
        context: {
          ...ctx,
          body: { ...ctx.body, revokeOtherSessions: true },
        },
      };
    }),
    after: createAuthMiddleware(async (ctx) => {
      await temporaryPasswordAfter(ctx);
      if (ctx.path !== "/change-password") return;
      if (ctx.context.returned instanceof APIError) return;

      const user = ctx.context.session?.user ?? ctx.context.newSession?.user;
      if (!user) return;
      await sendPasswordChangedNotice({
        email: user.email,
        event: "changed",
        locale: getLocaleFromHeaders(ctx.headers ?? new Headers()),
      });
    }),
  },

  plugins: [
    passkey(createPasskeyOptions(env.AUTH_URL)),
    // No storeInDatabase: the cookie is enough, and there is no column to migrate.
    lastLoginMethod({
      cookieName: LAST_LOGIN_METHOD_COOKIE,
      beforeStoreCookie: (ctx) => shouldRememberLoginMethod(ctx),
    }),
    ...(mcpOAuth ? mcpOAuthPlugins(mcpOAuth, { currentGrantId, isGrantActive }) : []),
    magicLink({
      sendMagicLink: async ({ email, url }, ctx) => {
        const reqHeaders = ctx?.request ? new Headers(ctx.request.headers) : new Headers();
        const locale = getLocaleFromHeaders(reqHeaders);
        const subject = subjectTranslations[locale] || subjectTranslations.fr;
        const html = await render(MagicLinkEmail({ url, locale }));
        await sendEmail({ to: email, subject, html });
      },
    }),
    emailOTP({
      async sendVerificationOTP({ email, otp, type }, ctx) {
        // E-mail verification and e-mail change by code are not offered.
        if (type !== "sign-in" && type !== "forget-password") return;
        // Without a transport the code would silently go nowhere; surface it
        // in the server logs so a misconfigured instance is still usable — on
        // a self-host without SMTP this is how the owner resets a password.
        if (!isEmailConfigured()) {
          console.log(`[auth] Email not configured — ${type} code for ${email}: ${otp}`);
          return;
        }
        const locale = getLocaleFromHeaders(ctx?.headers ?? new Headers());
        const html = await render(OTPEmail({ otp, locale, purpose: type }));
        await sendEmail({
          to: email,
          subject: `${getOtpEmailSubject(locale, type)}: ${otp}`,
          html,
        });
      },
    }),
  ],

  databaseHooks: {
    user: {
      create: {
        // Standalone instances are single-team: once the first account
        // exists (the operator, created right after boot), open registration
        // closes — a stranger reaching a deployed instance must not be able
        // to register and claim the store slot. Invited teammates keep
        // working: a pending, unexpired store invitation for the email
        // reopens the door. Applies to every provider, Google included.
        before: async (user) => {
          if (!isStandaloneMode) return;

          const existingUser = await db.query.users.findFirst({
            columns: { id: true },
          });
          if (!existingUser) return;

          const invitation = await db.query.storeInvitations.findFirst({
            columns: { id: true },
            where: and(
              eq(schema.storeInvitations.email, user.email.toLowerCase()),
              eq(schema.storeInvitations.status, "pending"),
              gt(schema.storeInvitations.expiresAt, new Date()),
            ),
          });
          if (!invitation) {
            throw new APIError("FORBIDDEN", {
              message: "Registration is closed on this instance",
              code: "REGISTRATION_CLOSED",
            });
          }
        },
        after: async (user, context) => {
          if (_userCreatedHook) {
            await _userCreatedHook({
              userId: user.id,
              headers: context?.headers ?? context?.request?.headers ?? null,
              path: context?.path ?? null,
            });
          }
        },
      },
    },
    session: {
      create: {
        after: async (session, context) => {
          // A password sign-in stands only if its password still exists
          // (./temporary-password.ts): refused before anything is notified.
          await confirmPasswordSignIn(session, context);
          if (_sessionHook) {
            await _sessionHook({
              userId: session.userId,
              path: context?.path ?? null,
            });
          }
        },
      },
    },
  },
});

/**
 * Whether an origin is one this instance trusts, as Better Auth decides it
 * (`trustedOriginCheck`, ./trusted-origins.ts): the chat endpoint's
 * same-origin check asks it.
 */
export const isTrustedAuthOrigin = trustedOriginCheck(authInstance);

/**
 * Verifies an access token sent to the MCP endpoint: signature against this
 * server's keys, issuer, audience (the MCP resource), expiry and type. Null
 * when it fails, or when OAuth is off on this instance.
 */
export const verifyMcpAccessToken = mcpOAuth
  ? createAccessTokenVerifier({
      issuer: mcpOAuth.issuer,
      audience: mcpOAuth.resource,
      loadJwks: () => authInstance.api.getJwks(),
    })
  : async () => null;

/** The pending authorization behind a consent page's signed query, or null. */
export function readConsentRequest(oauthQuery: string): Promise<OAuthConsentRequest | null> {
  return readOAuthConsentQuery(oauthQuery, env.AUTH_SECRET);
}

/**
 * Accepts or refuses a pending authorization for the signed-in user of
 * `headers`. Returns where to send the browser: back to the client.
 */
export function answerConsent(input: {
  oauthQuery: string;
  accept: boolean;
  headers: Headers;
}): Promise<string> {
  if (!mcpOAuth) throw new Error("OAuth is not served on this instance (AUTH_URL is not HTTPS).");
  return answerOAuthConsent(authInstance, mcpOAuth, input);
}

// ============================================================================
// Session accessor
// ============================================================================

interface SessionState {
  session: AuthSession;
  /** Read in the database: the cookie cache may be minutes old. */
  passwordChangeRequired: boolean;
}

async function readSessionState(): Promise<SessionState | null> {
  const requestHeaders = await headers();

  const readSession = async () => {
    try {
      return await authInstance.api.getSession({ headers: requestHeaders });
    } catch (error) {
      console.error("[auth] getSession failed, retrying once", error);
    }
    try {
      return await authInstance.api.getSession({ headers: requestHeaders });
    } catch (error) {
      console.error("[auth] getSession retry failed", error);
      return null;
    }
  };

  const session = await readSession();
  if (!session) return null;
  // The session's row, read in the database: one revoked or expired since
  // the cookie cache vouched for it opens nothing (./temporary-password.ts).
  const access = await readSessionAccess(session.session).catch((error: unknown) => {
    // Unknown is not "no": without the answer the session opens nothing.
    console.error("[auth] session could not be read in the database", error);
    return null;
  });
  if (!access) return null;

  return {
    session: {
      user: {
        id: session.user.id,
        name: session.user.name ?? null,
        email: session.user.email,
        image: session.user.image ?? null,
      },
      expires: session.session.expiresAt.toISOString(),
      sessionId: session.session.id,
    },
    passwordChangeRequired: access.passwordChangeRequired,
  };
}

/**
 * The signed-in user, in the shape NextAuth's auth() had, so consumers call
 * `const session = await auth()`. Null without a session, and while the
 * account still has to replace a temporary password: every page, action and
 * route that asks here stays closed until it is changed.
 */
export async function auth(): Promise<AuthSession | null> {
  const state = await readSessionState();
  return state && !state.passwordChangeRequired ? state.session : null;
}

/**
 * The session of a user who must replace a temporary password before
 * anything else, or null (no session, or no such requirement). For the pages
 * that send such a session to the password change, and that change itself.
 */
export async function passwordChangeSession(): Promise<AuthSession | null> {
  const state = await readSessionState();
  return state?.passwordChangeRequired ? state.session : null;
}

// Re-export for route handler convenience
export { toNextJsHandler };
