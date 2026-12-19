/**
 * A copy of the current page the app can print on its own (protocol.ts
 * `print` with `html`): every stylesheet inlined, every address absolute, no
 * script. The app renders it to PDF with the print styles, so what
 * `print:hidden` hides on paper stays hidden.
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

/** The CSS of every stylesheet the page can read (same origin), URLs made absolute. */
function collectStyles(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n");
      parts.push(absolutizeCssUrls(css, sheet.href ?? document.baseURI));
    } catch {
      // A cross-origin sheet hides its rules: it is linked instead, below.
      if (sheet.href) parts.push(`@import url("${sheet.href}");`);
    }
  }
  return parts.join("\n");
}

const URL_ATTRIBUTES = ["src", "href", "poster"] as const;

/** The page as a standalone HTML document for the app's printer. */
export function buildPrintableHtml(): string {
  const root = document.documentElement.cloneNode(true);
  if (!(root instanceof HTMLElement)) return "";

  for (const node of Array.from(root.querySelectorAll("script, noscript, link, style, iframe"))) {
    node.remove();
  }
  for (const element of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
    for (const attribute of URL_ATTRIBUTES) {
      const value = element.getAttribute(attribute);
      if (value && !/^(data|blob|mailto|tel):/i.test(value) && !value.startsWith("#")) {
        try {
          element.setAttribute(attribute, new URL(value, document.baseURI).href);
        } catch {
          // A malformed address stays as written.
        }
      }
    }
    // Responsive images: the app's renderer takes the plain `src`.
    element.removeAttribute("srcset");
  }

  const head = root.querySelector("head");
  const style = document.createElement("style");
  style.textContent = collectStyles();
  head?.append(style);

  return `<!doctype html>\n${root.outerHTML}`;
}
