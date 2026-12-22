import type { ActorStore } from "../procedures";

/** What the marketplace channel (reeent) takes from the app: its directory and the launch offer. */
export interface MarketplacePort {
  /** Seats of the launch cohort (`REEENT_LAUNCH_COHORT_SIZE`). */
  launchCohortSize: () => number;
  /** The directory listings that may be the store's, by id; null when the directory does not answer. */
  directoryMatches: (
    store: Pick<ActorStore, "name" | "latitude" | "longitude" | "address">,
  ) => Promise<{ businessId: string }[] | null>;
}
