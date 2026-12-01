import { headers } from "next/headers";

import { and, asc, eq } from "drizzle-orm";

import { db, excludeDemoStores, stores } from "@louez/db";

import { isStandaloneMode } from "@/lib/deployment";
import { getStorefrontSlugFromHost, getSubdomain, isLoopbackHost } from "@/lib/util.host";

import { env } from "@/env";

/**
 * The host the visitor typed.
 *
 * `host` is the last hop, which local HTTPS proxies and production ingresses
 * rewrite to their upstream (`localhost:60441`, …); `x-forwarded-host` is the
 * original one and wins whenever it is present.
 */
export const getRequestHost = async (): Promise<string> => {
  const headerStore = await headers();

  return (
    headerStore.get("x-forwarded-host")?.split(",")[0]?.trim() || headerStore.get("host") || ""
  );
};

/**
 * The store subdomain of the incoming host, or null when the host is not a
 * store subdomain (dashboard, www, apex, localhost). Delegates to the pure
 * host rule shared with the proxy and the oRPC client.
 */
const getStorefrontSubdomain = async (): Promise<string | null> =>
  getStorefrontSlugFromHost(await getRequestHost(), {
    appDomain: env.NEXT_PUBLIC_APP_DOMAIN,
    dashboardSubdomain: env.NEXT_PUBLIC_DASHBOARD_SUBDOMAIN,
  });

/**
 * Whether the incoming host serves a storefront at its root.
 *
 * Standalone instances always do. On a platform deployment only store
 * subdomains qualify: the dashboard subdomain also renders every storefront
 * under `/{slug}`, but those URLs are duplicates of the canonical store
 * subdomain and must stay out of search results.
 *
 * Cheap on purpose — no database round-trip, so robots.txt stays a pure
 * header read.
 */
export const isStorefrontHost = async (): Promise<boolean> => {
  if (isStandaloneMode()) {
    return true;
  }

  return Boolean(await getStorefrontSubdomain());
};

/**
 * Prefix for storefront links rendered on the current host.
 *
 * On the store's own subdomain, in standalone mode and in local preview mode
 * the proxy injects the slug, so links must stay slug-less: `/catalog`. On
 * other hosts — dashboard or localhost path-based routing, which serve the
 * same pages under `/{slug}` — they need the prefix: `/ddm/catalog`. A
 * slugged link on a store subdomain 404s (`/ddm/ddm/catalog`), which is why
 * this cannot be hardcoded.
 *
 * Handed to `StoreProvider.basePath`; `useStorefrontUrl().getUrl` reads it
 * from there on the client.
 */
export const getStorefrontPathPrefix = async (slug: string): Promise<string> => {
  if (isStandaloneMode()) {
    return "";
  }

  const host = await getRequestHost();

  // Local preview (PREVIEW_STORE_SLUG): the proxy serves this store slug-less
  // at the localhost root, mirroring a subdomain.
  if (env.PREVIEW_STORE_SLUG === slug && isLoopbackHost(host.split(":")[0].toLowerCase())) {
    return "";
  }

  const subdomain = getSubdomain(host, env.NEXT_PUBLIC_APP_DOMAIN);

  return subdomain?.toLowerCase() === slug.toLowerCase() ? "" : `/${slug}`;
};

/**
 * The onboarded store served at the root of the incoming host, or null when
 * the host is not a storefront. Standalone instances resolve the same store
 * the proxy serves at the root (the oldest onboarded one).
 */
export const resolveStoreFromHost = async () => {
  const columns = {
    id: true,
    slug: true,
    name: true,
    cgv: true,
    updatedAt: true,
    demoVertical: true,
    allowSearchIndexing: true,
  } as const;

  if (isStandaloneMode()) {
    return (
      (await db.query.stores.findFirst({
        columns,
        // A demo store never takes the single storefront of a self-hosted instance.
        where: and(eq(stores.onboardingCompleted, true), excludeDemoStores()),
        orderBy: [asc(stores.createdAt)],
      })) ?? null
    );
  }

  const subdomain = await getStorefrontSubdomain();

  if (!subdomain) {
    return null;
  }

  return (
    (await db.query.stores.findFirst({
      columns,
      where: and(eq(stores.slug, subdomain), eq(stores.onboardingCompleted, true)),
    })) ?? null
  );
};
