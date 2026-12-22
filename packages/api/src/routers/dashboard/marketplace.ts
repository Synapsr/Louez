import { z } from "zod";

import {
  confirmDirectoryClaimInput,
  enableMarketplaceChannelInput,
  marketplaceChannelErrors,
  marketplaceChannelWriteOutput,
} from "../../contracts/marketplace-channel";
import type { ProcedureScope } from "../../platform/permissions";
import type { ApiPorts } from "../../platform/ports";
import type { MarketplacePort } from "../../platform/ports/marketplace";
import { missingTransport } from "../../platform/procedures";
import {
  confirmDirectoryClaim,
  disableMarketplaceChannel,
  dismissDirectoryClaim,
  enableMarketplaceChannel,
} from "../../services/marketplace-channel";
import { toORPCError } from "../../utils/orpc-error";
import type { ProductContext } from "./product-context";
import { sessionStoreProcedure } from "./session-procedures";
import { settingsUpdated } from "./settings-context";

/** The store's marketplace channel (reeent): only its owner, or platform staff, switches it. */
const WRITE: ProcedureScope = { domain: "online_store", level: "write" };

function marketplacePort(ports: ApiPorts): MarketplacePort {
  if (!ports.marketplace) throw missingTransport();
  return ports.marketplace;
}

/** Runs a channel's write for its owner, then its effects. */
async function writeAsOwner(context: ProductContext, write: () => Promise<unknown>) {
  const { role } = context.actor;
  if (role !== "owner" && role !== "platform_admin") throw marketplaceChannelErrors.ownerOnly();
  try {
    await write();
  } catch (error) {
    throw toORPCError(error);
  }
  settingsUpdated(context, "marketplace");
  return { ok: true as const };
}

const enable = sessionStoreProcedure("online_store.enableMarketplaceChannel", WRITE)
  .input(enableMarketplaceChannelInput)
  .output(marketplaceChannelWriteOutput)
  .handler(({ context, input }) =>
    writeAsOwner(context, () =>
      enableMarketplaceChannel({
        source: "owner",
        storeId: context.actor.storeId,
        connectedByUserId: context.actor.credential.userId,
        input,
        launchCohortSize: marketplacePort(context.ports).launchCohortSize(),
      }),
    ),
  );

const disable = sessionStoreProcedure("online_store.disableMarketplaceChannel", WRITE)
  .input(z.object({}))
  .output(marketplaceChannelWriteOutput)
  .handler(({ context }) =>
    writeAsOwner(context, () => disableMarketplaceChannel({ storeId: context.actor.storeId })),
  );

const confirmClaim = sessionStoreProcedure("online_store.confirmDirectoryClaim", WRITE)
  .input(confirmDirectoryClaimInput)
  .output(marketplaceChannelWriteOutput)
  .handler(({ context, input: { businessId } }) =>
    writeAsOwner(context, async () => {
      const listings = await marketplacePort(context.ports).directoryMatches(context.store);
      if (!listings?.some((listing) => listing.businessId === businessId)) {
        throw marketplaceChannelErrors.listingNotOffered(businessId);
      }
      await confirmDirectoryClaim({ storeId: context.actor.storeId, businessId });
    }),
  );

const dismissClaim = sessionStoreProcedure("online_store.dismissDirectoryClaim", WRITE)
  .input(z.object({}))
  .output(marketplaceChannelWriteOutput)
  .handler(({ context }) =>
    writeAsOwner(context, () => dismissDirectoryClaim({ storeId: context.actor.storeId })),
  );

export const dashboardMarketplaceRouter = { enable, disable, confirmClaim, dismissClaim };
