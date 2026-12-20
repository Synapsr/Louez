import { getDemoParentOrigins } from "./landing-demos/policy";
export interface SecurityHeadersOptions {
  appDomain?: string;
  appUrl?: string;
  demoParentOrigins?: string;
  fromHelloApiUrl?: string;
  isDevelopment: boolean;
  /** Klibon's affiliate tag loads (components/klibon-tag.tsx): allow its script and pings. */
  klibonEnabled?: boolean;
  /** The Umami script (components/umami-analytics.tsx): its origin also receives the events. */
  umamiScriptUrl?: string;
}

/** Serves the Klibon tag, and receives its visit ping (image) and signup beacon. */
const KLIBON_ORIGIN = "https://go.klibon.com";

export interface SecurityHeader {
  key: string;
  value: string;
}

/** A URL without an origin of its own (`javascript:`, `data:`…) reads "null": no CSP source. */
const getOrigin = (value?: string): string | null => {
  try {
    const origin = value ? new URL(value).origin : null;
    return origin === "null" ? null : origin;
  } catch {
    return null;
  }
};

const getStorefrontWildcard = (appDomain?: string): string | null => {
  const baseDomain = (appDomain ?? "").split(":")[0];

  if (!baseDomain || ["localhost", "127.0.0.1"].includes(baseDomain)) {
    return null;
  }

  return `https://*.${baseDomain}`;
};

// The Graphical editor (development only, apps/web/graphical) previews fonts and
// style images from its account service and signs in against it.
const GRAPHICAL_EDITOR_ORIGIN = "https://www.graphicalui.com";

const buildContentSecurityPolicy = ({
  appDomain,
  fromHelloApiUrl,
  isDevelopment,
  klibonEnabled = false,
  umamiScriptUrl,
}: SecurityHeadersOptions): string => {
  const fromHelloOrigin = getOrigin(fromHelloApiUrl);
  const klibonOrigins = klibonEnabled ? [KLIBON_ORIGIN] : [];
  const storefrontWildcard = getStorefrontWildcard(appDomain);
  const umamiOrigin = getOrigin(umamiScriptUrl);
  const graphicalEditorOrigins = isDevelopment ? [GRAPHICAL_EDITOR_ORIGIN] : [];
  const directives = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      "https://js.stripe.com",
      "https://*.js.stripe.com",
      "https://maps.googleapis.com",
      "https://maps.gstatic.com",
      "https://eu-assets.i.posthog.com",
      "https://gleapjs.com",
      "https://api.gleap.io",
      "'unsafe-inline'",
      "'unsafe-eval'",
      ...(fromHelloOrigin ? [fromHelloOrigin] : []),
      ...klibonOrigins,
      ...(umamiOrigin ? [umamiOrigin] : []),
    ],
    "style-src": ["'self'", "'unsafe-inline'", "https://gleapjs.com"],
    "img-src": [
      "'self'",
      "data:",
      "blob:",
      "https://lh3.googleusercontent.com",
      "https://maps.googleapis.com",
      "https://maps.gstatic.com",
      "https://tiles.openfreemap.org",
      "https://gleapjs.com",
      "https://api.gleap.io",
      "https://staticfiles.gleap.io",
      "https://*.stripe.com",
      "https://img.youtube.com",
      "https://i.ytimg.com",
      ...(isDevelopment ? ["https://picsum.photos", "https://fastly.picsum.photos"] : []),
      "https://*.s3.amazonaws.com",
      "https://*.amazonaws.com",
      "https://*.scw.cloud",
      "https://*.cloud.ovh.net",
      "https://*.digitaloceanspaces.com",
      "https://*.r2.cloudflarestorage.com",
      "https://*.backblazeb2.com",
      "https://*.wasabisys.com",
      "https://*.linodeobjects.com",
      ...(fromHelloOrigin ? [fromHelloOrigin] : []),
      ...klibonOrigins,
      ...graphicalEditorOrigins,
    ],
    "font-src": ["'self'", "data:", ...graphicalEditorOrigins],
    "connect-src": [
      "'self'",
      "https://api.stripe.com",
      "https://maps.googleapis.com",
      "https://places.googleapis.com",
      "https://eu.i.posthog.com",
      "https://eu-assets.i.posthog.com",
      "https://api.gleap.io",
      "wss://ws.gleap.io",
      "https://tiles.openfreemap.org",
      ...(isDevelopment ? ["ws://localhost:*", "ws://127.0.0.1:*"] : []),
      ...(fromHelloOrigin ? [fromHelloOrigin] : []),
      // OpenReplay's tracker sends to 'self', which forwards (app/api/openreplay).
      ...klibonOrigins,
      ...(umamiOrigin ? [umamiOrigin] : []),
      ...graphicalEditorOrigins,
    ],
    "frame-src": [
      "'self'",
      "https://js.stripe.com",
      "https://*.js.stripe.com",
      "https://hooks.stripe.com",
      "https://gleapjs.com",
      "https://messenger-app.gleap.io",
      ...(storefrontWildcard ? [storefrontWildcard] : []),
    ],
    "worker-src": ["'self'", "blob:"],
    "media-src": ["'self'", "https://www.youtube.com", "https://youtube.com"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'self'"],
    ...(!isDevelopment ? { "upgrade-insecure-requests": [] } : {}),
  };

  return Object.entries(directives)
    .map(([directive, sources]) =>
      sources.length === 0 ? directive : `${directive} ${sources.join(" ")}`,
    )
    .join("; ");
};

export const buildSecurityHeaders = (options: SecurityHeadersOptions): SecurityHeader[] => [
  {
    key: "Content-Security-Policy",
    value: buildContentSecurityPolicy(options),
  },
  {
    key: "X-Frame-Options",
    value: "SAMEORIGIN",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "X-XSS-Protection",
    value: "1; mode=block",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(self), interest-cohort=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
];

/**
 * The storefront widget, framed by any site. It loads no marketing tracker
 * (lib/util.client-tracking.ts), and its policy allows none: built from the
 * instance's own settings only, it lets in no tracker's origin (fromHello,
 * Umami, Klibon, or one added later), so the browser would refuse a tracker
 * that reached the page. OpenReplay sends to the page's own origin: the
 * widget's providers leave it out (components/storefront/shell).
 */
export const buildEmbedSecurityHeaders = ({
  appDomain,
  isDevelopment,
}: SecurityHeadersOptions): SecurityHeader[] =>
  buildSecurityHeaders({ appDomain, isDevelopment })
    .filter((header) => header.key !== "X-Frame-Options")
    .map((header) =>
      header.key === "Content-Security-Policy"
        ? {
            ...header,
            value: header.value.replace(/frame-ancestors\s+'self'/, "frame-ancestors *"),
          }
        : header,
    );

/**
 * The handoff page (app/handoffs/[token]): its form posts to the page's own `continue` route,
 * which answers with a redirect to the provider (Stripe's onboarding or dashboard, the billing
 * card set-up). Chrome holds every redirect after a form submission to `form-action`, so under
 * `'self'` the user stays on the page while the step is recorded as opened. Any https address
 * may receive it: the provider's address is only known once the user continues, and providers
 * move between their own hosts, so a list of hosts would break without a sound. The page holds
 * no field for another form to collect beyond what it shows. Every other directive is the app's.
 */
export const buildHandoffSecurityHeaders = (options: SecurityHeadersOptions): SecurityHeader[] =>
  buildSecurityHeaders(options).map((header) =>
    header.key === "Content-Security-Policy"
      ? { ...header, value: header.value.replace(/form-action[^;]*/, "form-action 'self' https:") }
      : header,
  );

/** Fixture-only frames can be embedded by the marketing site. Business routes keep SAMEORIGIN. */
export const buildDemoSecurityHeaders = (options: SecurityHeadersOptions): SecurityHeader[] => {
  const appOrigin = getOrigin(options.appUrl) ?? `https://app.${options.appDomain}`;
  // Next streams/resumes the demo route over RSC. No business API is reachable from a scene.
  const connections = [
    `${appOrigin}/demos/landing/`,
    ...(options.isDevelopment
      ? [
          `${appOrigin}/_next/`,
          // The dev server's own HMR socket, whatever host previews it (Localify, Tailscale…).
          `${appOrigin.replace(/^http/, "ws")}/_next/`,
          // Dev overlay and browser devtools resolving server stack frames. Exact paths: a CSP
          // path without a trailing slash matches only itself.
          `${appOrigin}/__nextjs_source-map`,
          `${appOrigin}/__nextjs_original-stack-frames`,
          "ws://localhost:*",
          "ws://127.0.0.1:*",
          "wss://*.localify:*",
        ]
      : []),
  ];
  return buildSecurityHeaders(options)
    .filter((header) => header.key !== "X-Frame-Options")
    .map((header) =>
      header.key === "Content-Security-Policy"
        ? {
            ...header,
            value: header.value
              .replace(
                /frame-ancestors[^;]*/,
                `frame-ancestors 'self' ${getDemoParentOrigins(options.appDomain, options.isDevelopment, options.demoParentOrigins).join(" ")}`,
              )
              .replace(/form-action[^;]*/, "form-action 'none'")
              .replace(/connect-src[^;]*/, `connect-src ${connections.join(" ")}`),
          }
        : header,
    );
};
