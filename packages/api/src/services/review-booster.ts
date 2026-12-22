import { db, mergeStoreRow } from "@louez/db";
import type { ReviewBoosterSettings } from "@louez/types";
import {
  defaultReviewBoosterSettings,
  type ReviewBoosterSettingsInput,
  type reviewBoosterTemplateSchema,
} from "@louez/validations";
import type { z } from "zod";

import { reviewBoosterErrors } from "../contracts/review-booster";
import type { ReviewBoosterPort } from "../platform/ports/review-booster";

/**
 * The store's Review Booster settings: one JSON column that the settings and
 * the message template each patch, merged into what is stored now, under the
 * store's lock.
 */

/** Saves everything but the message template, which saves apart and is kept. */
export async function updateReviewBoosterSettings(
  store: { id: string; reviewBoosterSettings: ReviewBoosterSettings | null },
  input: ReviewBoosterSettingsInput,
  port: ReviewBoosterPort,
) {
  // Linking a Google listing and showing its reviews need the reviews.
  const { reviews, automation } = await port.access(store.id);
  if (!reviews) throw reviewBoosterErrors.notInPlan();

  const saved = store.reviewBoosterSettings;
  const turnsAutomationOn =
    (input.autoSendThankYouEmail && !saved?.autoSendThankYouEmail) ||
    (input.autoSendThankYouSms && !saved?.autoSendThankYouSms);
  if (!automation && turnsAutomationOn) throw reviewBoosterErrors.notInPlan();

  // Without automation access, passive fields (Google listing, storefront
  // display, portal prompt) remain editable while automated follow-up
  // channels cannot be activated.
  await mergeStoreRow(db, store.id, ({ reviewBoosterSettings: current }) => ({
    set: {
      reviewBoosterSettings: automation
        ? { ...current, ...input }
        : {
            ...current,
            ...input,
            autoSendThankYouEmail: input.googlePlaceId
              ? Boolean(current?.autoSendThankYouEmail && input.autoSendThankYouEmail)
              : false,
            autoSendThankYouSms: input.googlePlaceId
              ? Boolean(current?.autoSendThankYouSms && input.autoSendThankYouSms)
              : false,
            emailDelayHours: current?.emailDelayHours ?? input.emailDelayHours,
            smsDelayHours: current?.smsDelayHours ?? input.smsDelayHours,
          },
    },
  }));
}

/** Saves the message template alone: the settings saved apart are kept. */
export async function updateReviewBoosterTemplate(
  storeId: string,
  template: z.infer<typeof reviewBoosterTemplateSchema>,
  port: ReviewBoosterPort,
) {
  // Custom templates apply only to automated post-return requests.
  if (!(await port.access(storeId)).automation) throw reviewBoosterErrors.notInPlan();

  await mergeStoreRow(db, storeId, ({ reviewBoosterSettings }) => ({
    set: {
      reviewBoosterSettings: {
        ...(reviewBoosterSettings ?? defaultReviewBoosterSettings),
        template,
      },
    },
  }));
}
