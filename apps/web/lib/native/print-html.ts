/**
 * A copy of the current page the app can print on its own (protocol.ts
 * `print` with `html`): every stylesheet inlined, every address absolute, no
 * script. The app renders it to PDF with the print styles, so what
 * `print:hidden` hides on paper stays hidden.
 *
 * The app's renderer is a WebView of its own: the copy carries nothing that
 * runs or navigates there (scripts, frames, plugins, `<base>`, refreshes,
 * event handlers, `javascript:` addresses), and its styles cannot close their
 * `<style>` element.
 */

const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

/** `url(...)` of a stylesheet made absolute against the sheet's own address. */
export function absolutizeCssUrls(css: string, baseUrl: string): string {
  return css.replace(CSS_URL, (match, quote: string, url: string) => {
    if (/^(data|blob|https?):/i.test(url) || url.startsWith("#")) return match;
    try {
      return `url(${quote}${new URL(url, baseUrl).href}${quote})`;
    } catch {
      return match;
    }
  });
}

/**
 * `@import` of a cross-origin sheet, its address as a CSS string: quotes,
 * backslashes, line breaks and angle brackets escaped. Null for anything but
 * an http(s) address.
 */
export function cssImportRule(href: string): string | null {
  if (!/^https?:\/\//i.test(href)) return null;
  const escaped = href.replace(
    /["\\<>\n\r\f]/g,
    (character) => `\\${character.charCodeAt(0).toString(16)} `,
  );
  return `@import url("${escaped}");`;
}

/** CSS made safe as the text of a `<style>` element: no `</style` can end it early. */
export function styleElementText(css: string): string {
  return css.replace(/<\/(style)/gi, "<\\/$1");
}

/** The CSS of every stylesheet the page can read (same origin), URLs made absolute. */
function collectStyles(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n");
      parts.push(absolutizeCssUrls(css, sheet.href ?? document.baseURI));
    } catch {
      // A cross-origin sheet hides its rules: it is linked instead, below.
      const rule = sheet.href ? cssImportRule(sheet.href) : null;
      if (rule) parts.push(rule);
    }
  }
  return styleElementText(parts.join("\n"));
}

/** Elements that run, embed, navigate or restyle: none reaches the app's printer. */
const REMOVED_ELEMENTS =
  "script, noscript, link, style, iframe, frame, frameset, object, embed, base, meta[http-equiv]";

const URL_ATTRIBUTES = ["src", "href", "poster"] as const;

/** A `javascript:` address, as a browser reads it (spaces and control characters ignored). */
const isScriptUrl = (value: string): boolean =>
  /^javascript:/i.test(
    Array.from(value)
      .filter((character) => character.charCodeAt(0) > 0x20)
      .join(""),
  );

/**
 * Takes out of a cloned page what would run or navigate in the app's
 * renderer, and makes its addresses absolute against `baseUrl`.
 */
export function sanitizePrintableTree(root: Element, baseUrl: string): void {
  for (const node of Array.from(root.querySelectorAll(REMOVED_ELEMENTS))) {
    node.remove();
  }
  for (const element of [root, ...Array.from(root.querySelectorAll("*"))]) {
    for (const { name, value } of Array.from(element.attributes)) {
      if (name.toLowerCase().startsWith("on") || isScriptUrl(value)) {
        element.removeAttribute(name);
      }
    }
    for (const attribute of URL_ATTRIBUTES) {
      const value = element.getAttribute(attribute);
      if (value && !/^(data|blob|mailto|tel):/i.test(value) && !value.startsWith("#")) {
        try {
          element.setAttribute(attribute, new URL(value, baseUrl).href);
        } catch {
          // A malformed address stays as written.
        }
      }
    }
    // Responsive images: the app's renderer takes the plain `src`.
    element.removeAttribute("srcset");
  }
}

/** The page as a standalone HTML document for the app's printer. */
export function buildPrintableHtml(): string {
  const root = document.documentElement.cloneNode(true);
  if (!(root instanceof HTMLElement)) return "";

  sanitizePrintableTree(root, document.baseURI);

  const head = root.querySelector("head");
  const style = document.createElement("style");
  style.textContent = collectStyles();
  head?.append(style);

  return `<!doctype html>\n${root.outerHTML}`;
}
