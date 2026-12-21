/**
 * The marker of a line of an announcement's write-up
 * (`content/whats-new/<id>/<locale>.md`) that points to a purchase: a plan,
 * an upgrade, a credit top-up. The Louez app drops those lines
 * (lib/native/purchases.ts); a browser shows them, the marker being an HTML
 * comment. Put it at the end of the line: of a list item, the item goes; in
 * a paragraph, give the purchase sentence its own line (a single line break
 * reads as a space).
 */
export const WHATS_NEW_PURCHASE_MARKER = "<!-- purchase -->";

/** The write-up as the Louez app shows it: without the lines that point to a purchase. */
export const withoutPurchaseLines = (markdown: string): string =>
  markdown
    .split("\n")
    .filter((line) => !line.includes(WHATS_NEW_PURCHASE_MARKER))
    .join("\n");
