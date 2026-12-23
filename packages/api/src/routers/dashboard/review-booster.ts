import {
  getGooglePlaceInput,
  getGooglePlaceOutput,
  googlePlaceSearchErrors,
  reviewBoosterWriteOutput,
  searchGooglePlacesInput,
  searchGooglePlacesOutput,
  updateReviewBoosterInput,
  updateReviewBoosterTemplateInput,
} from "../../contracts/review-booster";
import type { ProcedureScope } from "../../platform/permissions";
import type { ApiPorts } from "../../platform/ports";
import type { ReviewBoosterPort } from "../../platform/ports/review-booster";
import { missingTransport } from "../../platform/procedures";
import {
  updateReviewBoosterSettings,
  updateReviewBoosterTemplate,
} from "../../services/review-booster";
import { sessionStoreProcedure } from "./session-procedures";
import { settingsUpdated } from "./settings-context";

/** The Review Booster: the store's Google listing, its reviews and the request after a return. */

const READ: ProcedureScope = { domain: "settings", level: "read" };
const WRITE: ProcedureScope = { domain: "settings", level: "write", role: "manage_settings" };

function reviewBoosterPort(ports: ApiPorts): ReviewBoosterPort {
  if (!ports.reviewBooster) throw missingTransport();
  return ports.reviewBooster;
}

const updateSettings = sessionStoreProcedure("settings.updateReviewBooster", WRITE)
  .input(updateReviewBoosterInput)
  .output(reviewBoosterWriteOutput)
  .handler(async ({ context, input }) => {
    await updateReviewBoosterSettings(context.store, input, reviewBoosterPort(context.ports));
    settingsUpdated(context, "reviewBooster");
    return { ok: true as const };
  });

const updateTemplate = sessionStoreProcedure("settings.updateReviewBoosterTemplate", WRITE)
  .input(updateReviewBoosterTemplateInput)
  .output(reviewBoosterWriteOutput)
  .handler(async ({ context, input }) => {
    await updateReviewBoosterTemplate(
      context.actor.storeId,
      input,
      reviewBoosterPort(context.ports),
    );
    settingsUpdated(context, "reviewBoosterTemplate");
    return { ok: true as const };
  });

const searchPlaces = sessionStoreProcedure("settings.searchGooglePlaces", READ)
  .input(searchGooglePlacesInput)
  .output(searchGooglePlacesOutput)
  .handler(async ({ context, input }) => {
    const search = await reviewBoosterPort(context.ports).searchPlaces(input.query);
    // Google not answering is said as such, never as a search without results.
    if (!search.ok) throw googlePlaceSearchErrors[search.failure]();
    return { results: search.results };
  });

const getPlaceDetails = sessionStoreProcedure("settings.getGooglePlaceDetails", READ)
  .input(getGooglePlaceInput)
  .output(getGooglePlaceOutput)
  .handler(async ({ context, input }) => ({
    place: await reviewBoosterPort(context.ports).placeDetails(input.placeId),
  }));

export const dashboardReviewBoosterRouter = {
  updateSettings,
  updateTemplate,
  searchPlaces,
  getPlaceDetails,
};
