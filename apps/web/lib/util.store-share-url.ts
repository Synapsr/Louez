/**
 * The public address the dashboard shares for a store: its Louez storefront,
 * or for a store that came from reeent its listing there, and nothing until
 * that listing is published. The share sheet (contexts/store-share-context.tsx)
 * and the Louez app's « Partager ma boutique » (lib/native/session-summary.server.ts)
 * both resolve it here.
 */
export const resolveStoreShareUrl = ({
  isFromReeent,
  listingUrl,
  storefrontUrl,
}: {
  isFromReeent: boolean;
  /** Its reeent listing, while it is published there. */
  listingUrl: string | null;
  storefrontUrl: string;
}): string | null => (isFromReeent ? listingUrl : storefrontUrl);
