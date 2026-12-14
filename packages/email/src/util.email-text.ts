import { toPlainText } from "@react-email/render";

/**
 * The plain-text part sent beside an email's HTML: what a client shows when it
 * reads no HTML, and what spam filters and notification previews read. The
 * hidden preview line and the images are left out; a link keeps its address.
 */
export const emailTextOf = (html: string): string => toPlainText(html);
