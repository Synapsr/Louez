import { directoryClaimSchema, marketplaceChannelEnableSchema } from "@louez/validations";
import { z } from "zod";

import { apiError } from "../platform/errors";

/** The store's marketplace channel (reeent), as its owner switches it from the dashboard. */

export const enableMarketplaceChannelInput = marketplaceChannelEnableSchema;
/** One of the directory's listings offered to the store. */
export const confirmDirectoryClaimInput = directoryClaimSchema;
export const marketplaceChannelWriteOutput = z.object({ ok: z.literal(true) });

export const marketplaceChannelErrors = {
  ownerOnly: () =>
    apiError("FORBIDDEN", "STORE_OWNER_ONLY", {
      message: "Only the store's owner can do this.",
      i18nKey: "errors.unauthorized",
    }),
  /** The directory no longer offers this listing to the store. */
  listingNotOffered: (businessId: string) =>
    apiError("BAD_REQUEST", "DIRECTORY_LISTING_NOT_OFFERED", {
      message: "The directory does not match this listing with the store.",
      i18nKey: "errors.invalidData",
      details: { businessId },
    }),
};
