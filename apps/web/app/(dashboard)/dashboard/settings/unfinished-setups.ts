import { eq } from "drizzle-orm";

import { db, storeLegalProfiles } from "@louez/db";
import type { ReviewBoosterSettings } from "@louez/types";

import type { SettingsNavigationUnfinishedId } from "@/components/dashboard/settings-navigation.constants";
import { isPlaceGone } from "@/lib/google-places/util.place-failures";

import { getSuperPdpEnrollment } from "./invoicing/queries";
import {
  isLegalIdentityComplete,
  toLegalProfileFormValues,
} from "./invoicing/util.legal-profile-form";
import { resolvePdpTransmissionView } from "./invoicing/util.pdp-transmission";
import {
  type InvoicingSetupProgress,
  isInvoicingSetupComplete,
  resolveInitialSetupStep,
} from "./invoicing/util.setup-progress";
import { isReviewBoosterUnfinished } from "./util.review-booster-unfinished";

/**
 * Electronic invoicing is started but not finished on the same condition the
 * invoicing page uses to offer "Reprendre la configuration": still in setup,
 * past the first step, or with a transmission waiting or interrupted.
 */
const isInvoicingUnfinished = async (storeId: string): Promise<boolean> => {
  const [profile, enrollment] = await Promise.all([
    db.query.storeLegalProfiles.findFirst({
      where: eq(storeLegalProfiles.storeId, storeId),
      columns: {
        legalName: true,
        legalForm: true,
        companyNumber: true,
        registeredAddress: true,
        registeredPostalCode: true,
        registeredCity: true,
        country: true,
        invoicingEnabled: true,
      },
    }),
    getSuperPdpEnrollment(storeId),
  ]);

  // Only the fields the progress reads; the rest of the form stays empty.
  const values = profile
    ? { ...toLegalProfileFormValues(null, profile.country), ...profile }
    : toLegalProfileFormValues(null, "");
  const { state } = resolvePdpTransmissionView({ enrollment, profile: values });
  const progress: InvoicingSetupProgress = {
    identityComplete: isLegalIdentityComplete(values),
    legalProfileSaved: profile !== undefined,
    emissionEnabled: values.invoicingEnabled,
    transmissionState: state,
  };

  if (isInvoicingSetupComplete(progress)) return false;
  return resolveInitialSetupStep(progress) > 0 || state === "pending" || state === "actionRequired";
};

/**
 * The settings pages whose feature the merchant started and left unfinished,
 * for the "À terminer" marker of the settings menu. A feature never started
 * gets nothing. A Google listing Google no longer knows counts as unfinished:
 * it must be linked again. Two indexed lookups at most; the review booster
 * reads the store already loaded.
 */
export const getUnfinishedSettingsSetups = async ({
  storeId,
  reviewBoosterSettings,
  electronicInvoicingEnabled,
}: {
  storeId: string;
  reviewBoosterSettings: ReviewBoosterSettings | null;
  electronicInvoicingEnabled: boolean;
}): Promise<SettingsNavigationUnfinishedId[]> => {
  const unfinished: SettingsNavigationUnfinishedId[] = [];

  // A marker is a hint: a failed lookup must never take the settings down.
  const invoicing = electronicInvoicingEnabled
    ? await isInvoicingUnfinished(storeId).catch(() => false)
    : false;

  if (invoicing) unfinished.push("invoicing");
  if (
    isReviewBoosterUnfinished(reviewBoosterSettings) ||
    isPlaceGone(reviewBoosterSettings?.googlePlaceId)
  ) {
    unfinished.push("review-booster");
  }

  return unfinished;
};
