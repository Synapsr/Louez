import { notFound } from "next/navigation";

export const instant = false;

/**
 * Any address the store does not have (a mistyped URL, an old link). Without
 * this route Next answers it with Louez's own 404, outside the store; here it
 * reaches the store's not-found, inside the store layout: its header, its
 * footer, its colours, and a way back into the catalogue. The store's real
 * pages are more specific and always win over this catch-all.
 */
export default function StorefrontUnknownPage() {
  notFound();
}
