"use server";

import { refuseOnDemoStore } from "@/lib/demo/refuse-on-demo-store";

import { revalidatePath } from "next/cache";

import { db, mergeStoreRow } from "@louez/db";
import { getCurrentStore, hasPermission } from "@/lib/store-context";
import { getStorePlan } from "@/lib/plan-limits";
import { searchPlaces, getPlaceDetails } from "@/lib/google-places";
import {
  reviewBoosterSettingsSchema,
  reviewBoosterTemplateSchema,
  googlePlaceSearchSchema,
  type ReviewBoosterSettingsInput,
} from "@louez/validations";

export async function updateReviewBoosterSettings(data: ReviewBoosterSettingsInput) {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return demoRefusal;
  const store = await getCurrentStore();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  if (!hasPermission(store.role, "manage_settings")) {
    return { error: "errors.permissionDenied" };
  }

  // Check plan access — linking Google Business & passive display require reviewBooster.
  const plan = await getStorePlan(store.id);
  if (!plan.features.reviewBooster) {
    return { error: "errors.featureNotAvailable" };
  }

  const validated = reviewBoosterSettingsSchema.safeParse(data);
  if (!validated.success) {
    return { error: "errors.invalidData" };
  }

  const tryingToEnableAutomation =
    (validated.data.autoSendThankYouEmail &&
      !store.reviewBoosterSettings?.autoSendThankYouEmail) ||
    (validated.data.autoSendThankYouSms && !store.reviewBoosterSettings?.autoSendThankYouSms);

  if (!plan.features.reviewBoosterAutomation && tryingToEnableAutomation) {
    return { error: "errors.featureNotAvailable" };
  }

  // Merged into what is stored now, under the store's lock: the message
  // template, saved apart, is kept. Without automation access, passive fields
  // (Google listing, storefront display, portal prompt) remain editable while
  // automated follow-up channels cannot be activated.
  await mergeStoreRow(db, store.id, ({ reviewBoosterSettings }) => {
    const next = plan.features.reviewBoosterAutomation
      ? { ...reviewBoosterSettings, ...validated.data }
      : {
          ...reviewBoosterSettings,
          ...validated.data,
          autoSendThankYouEmail: validated.data.googlePlaceId
            ? Boolean(
                reviewBoosterSettings?.autoSendThankYouEmail &&
                  validated.data.autoSendThankYouEmail,
              )
            : false,
          autoSendThankYouSms: validated.data.googlePlaceId
            ? Boolean(
                reviewBoosterSettings?.autoSendThankYouSms && validated.data.autoSendThankYouSms,
              )
            : false,
          emailDelayHours: reviewBoosterSettings?.emailDelayHours ?? validated.data.emailDelayHours,
          smsDelayHours: reviewBoosterSettings?.smsDelayHours ?? validated.data.smsDelayHours,
        };
    return { set: { reviewBoosterSettings: next } };
  });

  revalidatePath("/dashboard/settings/review-booster");
  revalidatePath(`/${store.slug}`); // Revalidate storefront
  return { success: true };
}

export async function searchGooglePlaces(query: string) {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return { ...demoRefusal, results: [] };
  const store = await getCurrentStore();
  if (!store) {
    return { error: "errors.unauthorized", results: [] };
  }

  const validated = googlePlaceSearchSchema.safeParse({ query });
  if (!validated.success) {
    return { error: "errors.invalidData", results: [] };
  }

  const results = await searchPlaces(validated.data.query);
  return { results };
}

export async function fetchGooglePlaceDetails(placeId: string) {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return { ...demoRefusal, details: null };
  const store = await getCurrentStore();
  if (!store) {
    return { error: "errors.unauthorized", details: null };
  }

  if (!placeId) {
    return { error: "errors.invalidData", details: null };
  }

  const details = await getPlaceDetails(placeId);
  return { details };
}

export async function updateReviewBoosterTemplate(input: {
  subject?: string;
  emailMessage?: string;
  smsMessage?: string;
}) {
  const parsed = reviewBoosterTemplateSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "errors.invalidData" };
  }
  const template = parsed.data;

  const store = await getCurrentStore();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  if (!hasPermission(store.role, "manage_settings")) {
    return { error: "errors.permissionDenied" };
  }

  // Check plan access — custom templates apply only to automated post-return requests.
  const plan = await getStorePlan(store.id);
  if (!plan.features.reviewBoosterAutomation) {
    return { error: "errors.featureNotAvailable" };
  }

  // The template, within the settings as stored now, under the store's lock:
  // a settings save meanwhile is kept.
  await mergeStoreRow(db, store.id, ({ reviewBoosterSettings }) => {
    const currentSettings = reviewBoosterSettings || {
      enabled: false,
      googlePlaceId: null,
      googlePlaceName: null,
      googlePlaceAddress: null,
      googleRating: null,
      googleReviewCount: null,
      displayReviewsOnStorefront: false,
      showReviewPromptInPortal: false,
      autoSendThankYouEmail: false,
      autoSendThankYouSms: false,
      emailDelayHours: 24,
      smsDelayHours: 24,
    };
    return { set: { reviewBoosterSettings: { ...currentSettings, template } } };
  });

  revalidatePath("/dashboard/settings/review-booster");
  return { success: true };
}
