import { cache } from "react";
import { cookies } from "next/headers";
import { ACTIVE_STORE_COOKIE, activeStoreCookieOptions } from "@/lib/active-store-cookie";
import { auth } from "@/lib/auth";
import { db, excludeDemoStores, isDemoStoreRow } from "@louez/db";
import { stores, storeMembers } from "@louez/db";
import { eq, and } from "drizzle-orm";
import { isStandaloneMode } from "@/lib/deployment";
import { isPlatformAdmin } from "@/lib/platform-admin";
import type {
  AiAdvisorSettings,
  AiPhoneSettings,
  StoreSettings,
  StoreTheme,
  EmailSettings,
  ReviewBoosterSettings,
  NotificationSettings,
  CustomerNotificationSettings,
} from "@louez/types";
import { hasPermission, type MemberRole, type Permission } from "@louez/utils";

export { hasPermission, type MemberRole, type Permission };

export type StoreWithRole = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  onboardingCompleted: boolean;
  role: MemberRole;
};

export type StoreWithFullData = {
  id: string;
  userId: string;
  name: string;
  slug: string;
  description: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  latitude: string | null;
  longitude: string | null;
  logoUrl: string | null;
  darkLogoUrl: string | null;
  faviconUrl: string | null;
  tagline: string | null;
  settings: StoreSettings | null;
  theme: StoreTheme | null;
  cgv: string | null;
  legalNotice: string | null;
  includeCgvInContract: boolean;
  stripeAccountId: string | null;
  stripeOnboardingComplete: boolean | null;
  stripeChargesEnabled: boolean | null;
  /** The processor of its online payments; null for Stripe Connect. */
  paymentProcessor: string | null;
  depositProcessor: string | null;
  /** When the home's offer of the store's own Stripe account was last closed. */
  stripeMigrationBannerDismissedAt: Date | null;
  emailSettings: EmailSettings | null;
  reviewBoosterSettings: ReviewBoosterSettings | null;
  aiAdvisorSettings: AiAdvisorSettings | null;
  aiPhoneSettings: AiPhoneSettings | null;
  notificationSettings: NotificationSettings | null;
  discordWebhookUrl: string | null;
  ownerPhone: string | null;
  customerNotificationSettings: CustomerNotificationSettings | null;
  icsToken: string | null;
  referralCode: string | null;
  /** Where the sign-up came from, e.g. the reeent marketplace (ADR 010). */
  signupOrigin: string | null;
  trialDays: number;
  discountPercent: number;
  discountDurationMonths: number;
  stripeCouponId: string | null;
  onboardingCompleted: boolean | null;
  /** False: the owner hid the store from search engines, and off the marketplace. */
  allowSearchIndexing: boolean;
  /** A demo store's trade (lib/demo), null for every other store. */
  demoVertical: string | null;
  demoExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  role: MemberRole;
};

/** Request-scoped session deduplication across layout, page and helpers during an RSC render. */
const getRequestSession = cache(() => auth());

const loadUserStores = cache(
  async (userId: string, email: string | null | undefined): Promise<StoreWithRole[]> => {
    const isAdmin = isPlatformAdmin(email);

    // Platform admins can access all stores
    if (isAdmin) {
      const [memberStores, allStores] = await Promise.all([
        db
          .select({
            id: stores.id,
            name: stores.name,
            slug: stores.slug,
            logoUrl: stores.logoUrl,
            onboardingCompleted: stores.onboardingCompleted,
            role: storeMembers.role,
          })
          .from(stores)
          .innerJoin(storeMembers, eq(stores.id, storeMembers.storeId))
          .where(eq(storeMembers.userId, userId)),
        db
          .select({
            id: stores.id,
            name: stores.name,
            slug: stores.slug,
            logoUrl: stores.logoUrl,
            onboardingCompleted: stores.onboardingCompleted,
          })
          .from(stores)
          // Visitors' demo stores (lib/demo) are not stores platform staff look after.
          .where(excludeDemoStores())
          .orderBy(stores.name),
      ]);

      const memberStoresById = new Map(memberStores.map((s) => [s.id, s]));

      // Combine: natural membership stores + admin-only stores
      const result: StoreWithRole[] = [];

      for (const store of allStores) {
        const memberStore = memberStoresById.get(store.id);
        if (memberStore) {
          // User is a natural member - use their actual role
          result.push({
            ...memberStore,
            onboardingCompleted: memberStore.onboardingCompleted === true,
          } as StoreWithRole);
        } else {
          // Admin access only - mark with platform_admin role
          result.push({
            ...store,
            onboardingCompleted: store.onboardingCompleted === true,
            role: "platform_admin" as const,
          });
        }
      }

      return result;
    }

    // Regular users: only stores they are members of
    const results = await db
      .select({
        id: stores.id,
        name: stores.name,
        slug: stores.slug,
        logoUrl: stores.logoUrl,
        onboardingCompleted: stores.onboardingCompleted,
        role: storeMembers.role,
      })
      .from(stores)
      .innerJoin(storeMembers, eq(stores.id, storeMembers.storeId))
      .where(eq(storeMembers.userId, userId))
      .orderBy(stores.name);

    return results.map((store) => ({
      ...store,
      onboardingCompleted: store.onboardingCompleted === true,
    })) as StoreWithRole[];
  },
);

/**
 * Get all stores the current user has access to
 * Platform admins get access to ALL stores with role 'platform_admin'
 */
export async function getUserStores(): Promise<StoreWithRole[]> {
  const session = await getRequestSession();
  if (!session?.user?.id) return [];
  return loadUserStores(session.user.id, session.user.email);
}

/**
 * Get the currently active store ID from cookie
 */
export async function getActiveStoreId(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(ACTIVE_STORE_COOKIE)?.value || null;
}

/**
 * Set the active store ID in cookie
 * Validates that the user has access to the store before setting (defense in depth)
 */
export async function setActiveStoreId(
  storeId: string,
): Promise<{ success: boolean; error?: string }> {
  // Validate storeId format (21-char nanoid)
  if (!storeId || typeof storeId !== "string" || storeId.length !== 21) {
    console.warn(
      "[SECURITY] setActiveStoreId called with invalid storeId format:",
      storeId?.substring(0, 30),
    );
    return { success: false, error: "errors.invalidStoreId" };
  }

  // Verify user is authenticated and has access to this store
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "errors.unauthenticated" };
  }

  // Use verifyStoreAccess which handles both regular members and platform admins
  const role = await verifyStoreAccess(storeId);
  if (!role) {
    // Log attempted unauthorized access for security monitoring
    console.warn(
      `[SECURITY] User ${session.user.id} attempted to set active store to ${storeId} without access`,
    );
    return { success: false, error: "errors.unauthorized" };
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_STORE_COOKIE, storeId, activeStoreCookieOptions);

  return { success: true };
}

/**
 * Make a store the active one, with the store switcher's check: a signed-in
 * user who may open the store (a member, or platform staff). Standalone
 * instances host a single store, so they never switch. In a Server Function
 * or a Route Handler only, as it sets the cookie.
 */
export async function switchActiveStore(
  storeId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "errors.unauthenticated" };
  }

  if (isStandaloneMode()) {
    return { success: false, error: "errors.unauthorized" };
  }

  // setActiveStoreId validates access too (defense in depth); this is the
  // explicit role check.
  const role = await verifyStoreAccess(storeId);
  if (!role) {
    return { success: false, error: "errors.unauthorized" };
  }

  const result = await setActiveStoreId(storeId);
  if (!result.success) {
    return { success: false, error: result.error || "errors.unauthorized" };
  }
  return { success: true };
}

/** What a dashboard link naming a store leads to (see app/api/active-store). */
export type StoreSwitchState =
  | { kind: "signed-out" }
  /** The same store, one the user may not open, or an unknown id: nothing to ask. */
  | { kind: "stay" }
  /** Another store of the user: they confirm before the dashboard changes store. */
  | {
      kind: "confirm";
      target: { id: string; name: string };
      current: { id: string; name: string };
    };

/**
 * Reads only: what a link naming `storeId` should do for the signed-in user.
 * The stores are the ones the store switcher offers (a member's, or every
 * store for platform staff), so `confirm` and `switchActiveStore` agree, and
 * a store the user may not open looks the same as one that does not exist.
 */
export async function getStoreSwitchState(storeId: string): Promise<StoreSwitchState> {
  const session = await auth();
  if (!session?.user?.id) return { kind: "signed-out" };
  if (!storeId || isStandaloneMode()) return { kind: "stay" };

  const userStores = await getUserStores();
  const target = userStores.find((store) => store.id === storeId);
  if (!target) return { kind: "stay" };

  // The store the dashboard shows now, as getCurrentStore picks it.
  const activeStoreId = await getActiveStoreId();
  const current = userStores.find((store) => store.id === activeStoreId) ?? userStores[0];
  if (!current || current.id === target.id) return { kind: "stay" };

  return {
    kind: "confirm",
    target: { id: target.id, name: target.name },
    current: { id: current.id, name: current.name },
  };
}

/**
 * Clear the active store cookie
 */
export async function clearActiveStore(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ACTIVE_STORE_COOKIE);
}

const loadCurrentStore = cache(
  async (
    userId: string,
    email: string | null | undefined,
    activeStoreId: string | null,
  ): Promise<StoreWithFullData | null> => {
    const isAdmin = isPlatformAdmin(email);

    // Fast path: active store cookie is set. Verify access and fetch the store
    // directly in parallel instead of loading every store in the database.
    if (activeStoreId) {
      const [store, membership] = await Promise.all([
        db.query.stores.findFirst({
          where: eq(stores.id, activeStoreId),
        }),
        db.query.storeMembers.findFirst({
          columns: { role: true },
          where: and(eq(storeMembers.storeId, activeStoreId), eq(storeMembers.userId, userId)),
        }),
      ]);

      if (store) {
        if (isAdmin) {
          // Platform staff never open demo stores, not even where they are a member.
          if (!isDemoStoreRow(store)) {
            return {
              ...store,
              role: (membership?.role as MemberRole | undefined) ?? "platform_admin",
            } as StoreWithFullData;
          }
        } else if (membership) {
          return {
            ...store,
            role: membership.role as MemberRole,
          } as StoreWithFullData;
        }
      }
    }

    const userStores = await loadUserStores(userId, email);
    if (userStores.length === 0) return null;

    // Default to first store (cookie will be set via middleware or Server Action)
    const fallbackStore = userStores[0];
    const store = await db.query.stores.findFirst({
      where: eq(stores.id, fallbackStore.id),
    });

    if (!store) return null;

    return {
      ...store,
      role: fallbackStore.role,
    } as StoreWithFullData;
  },
);

/**
 * Get the current store for the user with validation
 * This replaces the old getStoreForUser() pattern
 * Note: This does NOT set cookies - use setActiveStoreId in Server Actions only
 */
export async function getCurrentStore(): Promise<StoreWithFullData | null> {
  const [session, activeStoreId] = await Promise.all([getRequestSession(), getActiveStoreId()]);
  if (!session?.user?.id) return null;
  return loadCurrentStore(session.user.id, session.user.email, activeStoreId);
}

/** The signed-in user's id, or null: what keys the choices they keep on their browser. */
export async function getCurrentUserId(): Promise<string | null> {
  const session = await getRequestSession();
  return session?.user?.id ?? null;
}

/**
 * Get the current store ID (lightweight version for actions)
 * Note: This does NOT set cookies - defaults to first store if no cookie
 */
export async function getCurrentStoreId(): Promise<string | null> {
  const [session, activeStoreId] = await Promise.all([getRequestSession(), getActiveStoreId()]);
  if (!session?.user?.id) return null;

  const userStores = await loadUserStores(session.user.id, session.user.email);
  if (userStores.length === 0) return null;

  const activeStore = userStores.find((s) => s.id === activeStoreId);

  if (activeStore) return activeStore.id;

  // Default to first store (don't set cookie here)
  return userStores[0].id;
}

/**
 * Get the current user's role in the active store
 */
export async function getCurrentStoreRole(): Promise<MemberRole | null> {
  const [session, activeStoreId] = await Promise.all([getRequestSession(), getActiveStoreId()]);
  if (!session?.user?.id) return null;

  const userStores = await loadUserStores(session.user.id, session.user.email);
  if (userStores.length === 0) return null;

  const activeStore = userStores.find((s) => s.id === activeStoreId) || userStores[0];

  return activeStore.role;
}

/**
 * Check if the current user has a specific permission in the active store
 */
export async function currentUserHasPermission(permission: Permission): Promise<boolean> {
  const role = await getCurrentStoreRole();
  if (!role) return false;
  return hasPermission(role, permission);
}

/**
 * The role the signed-in user opens `storeId` with, or null when they may not open it.
 * Platform staff open every store but a demo one, as `getUserStores` lists them: their
 * own role where they are a member, else `platform_admin`; a demo store, or one that does
 * not exist, never, not even one they are a member of. Anyone else opens the stores they
 * are a member of, with their role there.
 */
export async function verifyStoreAccess(storeId: string): Promise<MemberRole | null> {
  const session = await getRequestSession();
  if (!session?.user?.id) return null;

  const staff = isPlatformAdmin(session.user.email);
  if (staff) {
    const [store, membership] = await Promise.all([
      db.query.stores.findFirst({
        where: and(eq(stores.id, storeId), excludeDemoStores()),
        columns: { id: true },
      }),
      db.query.storeMembers.findFirst({
        columns: { role: true },
        where: and(eq(storeMembers.storeId, storeId), eq(storeMembers.userId, session.user.id)),
      }),
    ]);
    if (!store) return null;
    return (membership?.role as MemberRole | undefined) ?? "platform_admin";
  }

  const membership = await db.query.storeMembers.findFirst({
    columns: { role: true },
    where: and(eq(storeMembers.storeId, storeId), eq(storeMembers.userId, session.user.id)),
  });
  return (membership?.role as MemberRole | undefined) ?? null;
}
