import type { SetupProgressCounts } from "./setup-progress";

/**
 * The setup list shows where prod's home showed it: while the store is new,
 * the home's « virgin » or « building » states (determineStoreState), never
 * as a lasting card for a store already renting. Pure, so the sidebar (a
 * client component) reads it without the database module.
 */
export const isSetupListShown = (counts: SetupProgressCounts): boolean =>
  (counts.activeProductCount === 0 && counts.totalReservations === 0) || counts.customerCount === 0;
