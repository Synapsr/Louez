/**
 * The HTML a page asks the app to print (`print` with `html`), made safe for
 * expo-print's renderer: a WebView of its own, with none of the dashboard
 * WebViews' protections (no navigation policy, content access on, no CSP).
 * Pure (no React Native import) for `node --test`.
 *
 * The web already sends a copy without scripts (apps/web/lib/native/
 * print-html.ts); this is the app's own guard, whatever the page sent:
 * - elements that run, embed, navigate or submit are removed;
 * - `on*` event attributes are removed;
 * - a strict Content-Security-Policy comes first: no script, no frame, no
 *   request except images and fonts of the dashboard's origin (and `data:`).
 */

/** Removed with everything inside them (an unclosed one takes the rest of the document). */
const CONTAINERS = ["script", "iframe", "object", "applet", "frameset", "noembed", "noframes"];
/** Removed as tags; what a form holds stays on paper. */
const TAGS = ["meta", "base", "link", "embed", "form", "frame", "portal"];

const CONTAINER_PATTERN = new RegExp(
  `<(${CONTAINERS.join("|")})\\b[\\s\\S]*?(?:<\\/\\1\\b[^>]*>|$)`,
  "gi",
);
const TAG_PATTERN = new RegExp(`<\\/?(?:${TAGS.join("|")})\\b[^>]*>?`, "gi");
const DOCTYPE_PATTERN = /<!doctype[^>]*>?/gi;
/**
 * A start tag, quoted runs read whole (a `>` inside one does not end it).
 * Each character matches one branch only, and a tag stops at the next `<`:
 * no costly backtracking on a crafted document.
 */
const START_TAG_PATTERN = /<[a-z](?:"[^"]*"|'[^']*'|[^"'<>])*>/gi;
const EVENT_ATTRIBUTE_PATTERN = /([\s/"'])on[^\s/>"'=]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']*))?/gi;

/** Passes are repeated until nothing changes, so a removal cannot join two halves into a tag. */
const MAX_PASSES = 20;

function stripOnce(html: string): string {
  return html
    .replace(DOCTYPE_PATTERN, "")
    .replace(CONTAINER_PATTERN, "")
    .replace(TAG_PATTERN, "")
    .replace(START_TAG_PATTERN, (tag) => tag.replace(EVENT_ATTRIBUTE_PATTERN, "$1"));
}

/** The policy put in front of the printed document. */
export function printContentSecurityPolicy(origin: string): string {
  return [
    "default-src 'none'",
    "script-src 'none'",
    "style-src 'unsafe-inline'",
    `img-src ${origin} data:`,
    `font-src ${origin} data:`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

export function sanitizePrintHtml(html: string, origin: string): string {
  let body = html;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const next = stripOnce(body);
    if (next === body) break;
    body = next;
  }
  // Still changing after every pass: a crafted document, nothing of it is printed.
  if (stripOnce(body) !== body) body = "";
  const policy = printContentSecurityPolicy(origin).replace(/"/g, "&quot;");
  // First in the document: the policy covers everything after it, in standards mode.
  return `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="${policy}">${body}`;
}
