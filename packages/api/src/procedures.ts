import { auth } from "@louez/auth";
import { db, stores } from "@louez/db";
import { hasPermission } from "@louez/utils";
import type { Permission } from "@louez/utils";
import { and, eq } from "drizzle-orm";
import { os, ORPCError } from "@orpc/server";
import type { BaseContext, DashboardContext, StorefrontContext, StoreData } from "./context";
import { demoStoreRefusal, isRefusedOnDemoStore } from "./platform/demo-store-policy";
import {
  isNativeAppRequest,
  isRefusedInNativeApp,
  nativeAppPurchaseRefusal,
} from "./platform/native-app-policy";
import { readBetterAuthSession } from "./platform/actor";
import { platformErrors } from "./platform/errors";
import { createAvailabilityMemo } from "./services/availability";

/**
 * Public procedure - no authentication required
 */
export const publicProcedure = os.$context<BaseContext>();

/**
 * Dashboard procedure - requires authenticated user with store access.
 * `getCurrentStore` is injected via context by the route handler.
 */
export const dashboardProcedure = publicProcedure.use(async ({ context, next, path }) => {
  const session = await auth();
  if (!session?.user) {
    // Signed in, but still on a temporary password: refused as the platform's procedures refuse it.
    const user = await readBetterAuthSession(context.headers);
    if (user?.mustChangePassword) throw platformErrors.passwordChangeRequired();
    throw new ORPCError("UNAUTHORIZED", {
      message: "errors.unauthenticated",
    });
  }

  if (!context.getCurrentStore) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "getCurrentStore not provided in context",
    });
  }

  const store = await context.getCurrentStore();
  if (!store) {
    throw new ORPCError("FORBIDDEN", {
      message: "errors.unauthorized",
    });
  }
  // A demo store (packages/db demo-stores.ts) refuses what reaches outside its sandbox.
  if (store.demoVertical && isRefusedOnDemoStore(path)) {
    throw demoStoreRefusal();
  }
  // No purchase from inside the Louez app (platform/native-app-policy.ts).
  if (isRefusedInNativeApp(path) && isNativeAppRequest(context.headers)) {
    throw nativeAppPurchaseRefusal();
  }
  if (context.errorScope) {
    context.errorScope.client = "session";
    context.errorScope.storeId = store.id;
    context.errorScope.actorId = session.user.id;
  }

  return next({
    context: {
      ...context,
      session,
      store: store as StoreData,
      role: store.role,
    } satisfies DashboardContext,
  });
});

/**
 * Helper to create a procedure that requires a specific permission
 */
export function requirePermission(permission: Permission) {
  return dashboardProcedure.use(async ({ context, next }) => {
    if (!hasPermission(context.role, permission)) {
      throw new ORPCError("FORBIDDEN", {
        message: "errors.permissionDenied",
      });
    }
    return next({ context });
  });
}

/**
 * Storefront procedure - public but requires store context via header.
 * `getCustomerSession` is injected via context by the route handler.
 *
 * The store row is read once here, with the columns storefront services
 * need, and handed down through the context; a store still in onboarding is
 * invisible, like on every other storefront entry point.
 */
export const storefrontProcedure = publicProcedure.use(async ({ context, next }) => {
  // Get store slug from header (set by client)
  const storeSlug = context.headers.get("x-store-slug");
  if (!storeSlug) {
    throw new ORPCError("BAD_REQUEST", {
      message: "errors.missingStoreContext",
    });
  }

  const store = await db.query.stores.findFirst({
    columns: {
      id: true,
      slug: true,
      name: true,
      settings: true,
      onboardingCompleted: true,
    },
    where: and(eq(stores.slug, storeSlug), eq(stores.onboardingCompleted, true)),
  });

  if (!store) {
    throw new ORPCError("NOT_FOUND", {
      message: "errors.storeNotFound",
    });
  }
  if (context.errorScope) context.errorScope.client = "storefront";

  // Get customer session if exists (from cookie)
  let customer = null;
  if (context.getCustomerSession) {
    const customerSession = await context.getCustomerSession(storeSlug);
    customer = customerSession?.customer ?? null;
  }

  return next({
    context: {
      ...context,
      storeSlug,
      store,
      customer,
      availabilityMemo: createAvailabilityMemo(),
    } satisfies StorefrontContext,
  });
});

/**
 * Storefront procedure that requires authenticated customer
 */
export const storefrontAuthProcedure = storefrontProcedure.use(async ({ context, next }) => {
  if (!context.customer) {
    throw new ORPCError("UNAUTHORIZED", {
      message: "errors.customerNotAuthenticated",
    });
  }
  return next({ context });
});
