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
import { LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH } from "@/lib/native/protocol";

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

/** A CSS rule as the CSSOM gives it: a style rule has a selector, a group has rules. */
export interface PrintableCssRule {
  cssText: string;
  selectorText?: string;
  cssRules?: ArrayLike<PrintableCssRule>;
}

/** At-rules that only group other rules: theirs go through the same test. */
const GROUPING_AT_RULE = /^@(media|supports|layer|container)\b/i;
/** A pseudo-element styles its element: the selector is tested without it. */
const PSEUDO_ELEMENT = /::[\w-]+(\([^)]*\))?/g;

function selectorMatches(selector: string, matches: (selector: string) => boolean): boolean {
  try {
    return matches(selector.replace(PSEUDO_ELEMENT, "").trim() || "*");
  } catch {
    // A selector the browser cannot test may still apply.
    return true;
  }
}

/**
 * The rules that can style the page: a style rule whose selector matches
 * nothing in it is left out (the app takes a document of at most
 * LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH characters, and the dashboard's
 * stylesheet alone comes close). Fonts, keyframes and the order of the layers
 * stay.
 */
export function usedCssRules(
  rules: ArrayLike<PrintableCssRule>,
  matches: (selector: string) => boolean,
): string[] {
  const used: string[] = [];
  for (const rule of Array.from(rules)) {
    if (rule.selectorText !== undefined) {
      if (rule.cssRules?.length || selectorMatches(rule.selectorText, matches)) {
        used.push(rule.cssText);
      }
      continue;
    }
    const prelude = rule.cssRules ? rule.cssText.slice(0, rule.cssText.indexOf("{")).trim() : "";
    if (!rule.cssRules || !GROUPING_AT_RULE.test(prelude)) {
      used.push(rule.cssText);
      continue;
    }
    const inner = usedCssRules(rule.cssRules, matches);
    if (inner.length > 0) used.push(`${prelude} {\n${inner.join("\n")}\n}`);
    else if (/^@layer\b/i.test(prelude)) used.push(`${prelude} {}`);
  }
  return used;
}

const matchesPage = (selector: string) => document.querySelector(selector) !== null;

/** The CSS of every stylesheet the page can read (same origin) that can style it, URLs made absolute. */
function collectStyles(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = usedCssRules(sheet.cssRules, matchesPage).join("\n");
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

/** Whether the app takes this document in a single `print` message. */
export function fitsNativePrint(html: string): boolean {
  return html.length > 0 && html.length <= LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH;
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
