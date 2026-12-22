import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, eq, isNull, sql } from "drizzle-orm";

import { accountErrors } from "@louez/api/contracts/account";
import { platformErrors } from "@louez/api/platform/errors";
import type { AccountPort } from "@louez/api/platform/ports/account";
import { db, users } from "@louez/db";

import { persistSignupOrigin } from "@/lib/acquisition/signup-origin";
import {
  findDuplicateKeyboardShortcut,
  keyboardShortcutIds,
  keyboardShortcutOverridesSchema,
  resolveKeyboardShortcuts,
} from "@/lib/keyboard-shortcuts";
import { captureProductServerEvent } from "@/lib/product-analytics/analytics";
import { productAnalyticsEvents } from "@/lib/product-analytics/analytics-events";
import { getImageFiles } from "@/lib/storage/files";
import { switchActiveStore } from "@/lib/store-context";
import {
  keepKnownAnnouncementIds,
  keepKnownFeatureIds,
  parseWhatsNewProgress,
  type WhatsNewProgress,
} from "@/lib/whats-new.progress";

/**
 * Sends onboarding analytics once the response is out, so the owner does not
 * wait for PostHog before seeing the next step. Outside a request scope (a
 * script or a test), `after` throws and the task runs now. The analytics
 * helpers swallow their own errors.
 */
function sendAfterResponse(task: () => Promise<unknown>): void {
  try {
    after(task);
  } catch {
    void task();
  }
}

/**
 * The address of the avatar a save names. The key can only name a file of the
 * user's avatar folder, and the URL comes from it, whatever the storage mode.
 * Undefined keeps the photo, null removes it.
 */
async function avatarUrl(
  userId: string,
  imageKey: string | null | undefined,
): Promise<string | null | undefined> {
  return imageKey ? getImageFiles().url(`users/${userId}/${imageKey}`) : imageKey;
}

const updateInfo: AccountPort["updateInfo"] = async ({ userId, name, imageKey }) => {
  const imageUrl = await avatarUrl(userId, imageKey);
  await db
    .update(users)
    .set({
      name,
      ...(imageUrl !== undefined ? { image: imageUrl } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
};

const updateProfile: AccountPort["updateProfile"] = async ({
  userId,
  name,
  businessType,
  productCategory,
  fleetSize,
  imageKey,
}) => {
  const imageUrl = await avatarUrl(userId, imageKey);

  await persistSignupOrigin(userId);
  await db
    .update(users)
    .set({
      name,
      businessType,
      productCategory,
      fleetSize,
      ...(imageUrl !== undefined ? { image: imageUrl } : {}),
      // Keep the first completion date if the user re-submits the step
      profileCompletedAt: sql`COALESCE(${users.profileCompletedAt}, NOW())`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));

  sendAfterResponse(() =>
    captureProductServerEvent({
      distinctId: userId,
      event: productAnalyticsEvents.onboardingProfileCompleted,
      properties: {
        business_type: businessType,
        product_category: productCategory,
        fleet_size: fleetSize,
        avatar_action: imageUrl === undefined ? "kept" : imageUrl ? "uploaded" : "removed",
        $set: {
          ...(businessType ? { business_type: businessType } : {}),
          ...(productCategory ? { product_category: productCategory } : {}),
          ...(fleetSize ? { fleet_size: fleetSize } : {}),
        },
      },
    }),
  );
};

const saveAcquisitionChannel: AccountPort["saveAcquisitionChannel"] = async ({
  userId,
  channel,
  other: typedOther,
}) => {
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { acquisitionChannel: true },
  });
  if (!user) throw platformErrors.unauthenticated();

  // Never overwrite an existing answer ('invitation', a previous reply, …)
  if (user.acquisitionChannel) return;

  const other = channel === "other" ? typedOther?.trim() || null : null;

  await db
    .update(users)
    .set({
      acquisitionChannel: channel,
      acquisitionChannelOther: other,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));

  if (channel !== "skipped") {
    sendAfterResponse(() =>
      captureProductServerEvent({
        distinctId: userId,
        event: productAnalyticsEvents.acquisitionChannelReported,
        properties: {
          acquisition_channel: channel,
          acquisition_channel_other: other,
          $set: {
            acquisition_channel: channel,
          },
        },
      }),
    );
  } else {
    // A dedicated event (rather than acquisition_channel_reported with
    // channel=skipped) keeps the channel breakdowns clean while still
    // closing the funnel for users who skip the question.
    sendAfterResponse(() =>
      captureProductServerEvent({
        distinctId: userId,
        event: productAnalyticsEvents.onboardingSourceSkipped,
        properties: {
          feature: "onboarding",
          surface: "dashboard",
        },
      }),
    );
  }
};

/**
 * Records the first time the reeent education step was acknowledged so the
 * onboarding gate remains stable across browsers and cookie expiration, and
 * stores the pro/particulier answer the step asks up front (ADR 010).
 */
const acknowledgeReeentIntro: AccountPort["acknowledgeReeentIntro"] = async ({
  userId,
  status,
}) => {
  await persistSignupOrigin(userId);
  await db
    .update(users)
    .set({ reeentIntroAcknowledgedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(users.id, userId), isNull(users.reeentIntroAcknowledgedAt)));

  // "Professionnel" stays unwritten: the profile step refines it into one of the
  // three professional options. "Particulier" is already the final value, but it
  // never overwrites an answer the user gave before.
  if (status === "individual") {
    await db
      .update(users)
      .set({ businessType: "individual", updatedAt: new Date() })
      .where(and(eq(users.id, userId), isNull(users.businessType)));
  }
};

const updateKeyboardShortcuts: AccountPort["updateKeyboardShortcuts"] = async ({
  userId,
  overrides,
}) => {
  const parsed = keyboardShortcutOverridesSchema.safeParse(overrides);
  if (!parsed.success) throw accountErrors.keyboardShortcutsInvalid();
  if (findDuplicateKeyboardShortcut(resolveKeyboardShortcuts(parsed.data))) {
    throw accountErrors.keyboardShortcutsInvalid();
  }

  const hasOverrides = keyboardShortcutIds.some(
    (shortcutId) => parsed.data[shortcutId] !== undefined,
  );

  await db
    .update(users)
    .set({
      keyboardShortcuts: hasOverrides ? parsed.data : null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
};

/**
 * Reads the stored progress, merges the new ids in and writes it back. Merging
 * server-side (rather than letting the client send the whole object) keeps a
 * second tab from erasing what the first one just marked as read.
 */
async function persistWhatsNewProgress(
  userId: string,
  merge: (current: WhatsNewProgress) => WhatsNewProgress,
) {
  const row = await db.query.users.findFirst({
    columns: { whatsNewProgress: true },
    where: eq(users.id, userId),
  });

  await db
    .update(users)
    .set({
      updatedAt: new Date(),
      whatsNewProgress: merge(parseWhatsNewProgress(row?.whatsNewProgress)),
    })
    .where(eq(users.id, userId));
}

/** Called when the changelog is opened, and when a single entry is read. */
const markWhatsNewSeen: AccountPort["markWhatsNewSeen"] = async ({ userId, announcementIds }) => {
  const seenIds = keepKnownAnnouncementIds(announcementIds);
  if (seenIds.length === 0) return;

  await persistWhatsNewProgress(userId, (current) => ({
    ...current,
    seenIds: [...new Set([...current.seenIds, ...seenIds])],
  }));
};

/** Called when a contextual `NewFeatureBadge` is clicked away. */
const dismissWhatsNewFeature: AccountPort["dismissWhatsNewFeature"] = async ({
  userId,
  featureId,
}) => {
  const dismissedFeatureIds = keepKnownFeatureIds([featureId]);
  if (dismissedFeatureIds.length === 0) return;

  await persistWhatsNewProgress(userId, (current) => ({
    ...current,
    dismissedFeatureIds: [...new Set([...current.dismissedFeatureIds, ...dismissedFeatureIds])],
  }));
};

/**
 * The check is shared with the dashboard links that name a store
 * (app/api/active-store); standalone instances never switch. The cookie is set
 * through `next/headers`, which adds it to the answer of the RPC route.
 */
const switchStore: AccountPort["switchStore"] = async (storeId) => {
  const result = await switchActiveStore(storeId);
  if (!result.success) throw platformErrors.noStore();
  revalidatePath("/dashboard");
};

/** The signed-in user's account, as the app writes it (packages/api platform/ports/account.ts). */
export const accountPort: AccountPort = {
  updateInfo,
  updateProfile,
  saveAcquisitionChannel,
  acknowledgeReeentIntro,
  updateKeyboardShortcuts,
  markWhatsNewSeen,
  dismissWhatsNewFeature,
  switchStore,
};
