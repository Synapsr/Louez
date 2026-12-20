import assert from "node:assert/strict";
import { after, test } from "node:test";

import { Window } from "happy-dom";

import { LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH } from "@/lib/native/protocol";

import {
  absolutizeCssUrls,
  cssImportRule,
  fitsNativePrint,
  sanitizePrintableTree,
  styleElementText,
  usedCssRules,
} from "./print-html";

test("a document longer than the app takes is never sent to it", () => {
  assert.equal(fitsNativePrint("<!doctype html><p>ok</p>"), true);
  assert.equal(fitsNativePrint("x".repeat(LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH)), true);
  assert.equal(fitsNativePrint("x".repeat(LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH + 1)), false);
  assert.equal(fitsNativePrint(""), false);
});

test("a stylesheet's addresses become absolute against the sheet", () => {
  const css =
    "@font-face{src:url(/_next/static/media/a.woff2)} .b{background:url('../img/b.png')} .c{mask:url(\"c.svg\")}";
  assert.equal(
    absolutizeCssUrls(css, "https://app.louez.test/_next/static/css/app.css"),
    "@font-face{src:url(https://app.louez.test/_next/static/media/a.woff2)} .b{background:url('https://app.louez.test/_next/static/img/b.png')} .c{mask:url(\"https://app.louez.test/_next/static/css/c.svg\")}",
  );
});

test("data, blob, absolute and fragment addresses are left as they are", () => {
  const css =
    ".a{background:url(data:image/png;base64,AAA)} .b{filter:url(#f)} .c{background:url(https://cdn.test/x.png)}";
  assert.equal(absolutizeCssUrls(css, "https://app.louez.test/"), css);
});

const PAGE_URL = "https://app.louez.test/dashboard/reservations/r1";
// Parsed inert: nothing runs and nothing loads, as in a page's cloned tree.
const window = new Window({
  url: PAGE_URL,
  settings: {
    disableJavaScriptEvaluation: true,
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
    disableIframePageLoading: true,
  },
});
after(() => window.happyDOM.close());
// The browser's parser, as lib/testing/install-dom.ts hands out its globals.
Object.assign(globalThis, { DOMParser: window.DOMParser });

const page = (html: string) => new DOMParser().parseFromString(html, "text/html");

test("a cross-origin sheet's address stays one CSS string", () => {
  assert.equal(
    cssImportRule('https://cdn.test/a.css?x=");}body{display:none}</style><script>'),
    '@import url("https://cdn.test/a.css?x=\\22 );}body{display:none}\\3c /style\\3e \\3c script\\3e ");',
  );
  assert.equal(cssImportRule("javascript:alert(1)"), null);
  assert.equal(cssImportRule("data:text/css,body{}"), null);
});

test("only the CSS rules that can style the page are copied", () => {
  const onPage = new Set(["html", ".a", ".a:is(.b)"]);
  const matches = (selector: string) => {
    if (selector.includes("!")) throw new SyntaxError(selector);
    return onPage.has(selector);
  };
  const style = (cssText: string) => ({
    cssText,
    selectorText: cssText.slice(0, cssText.indexOf("{")),
  });
  const group = (prelude: string, rules: ReturnType<typeof style>[]) => ({
    cssText: `${prelude}{${rules.map((rule) => rule.cssText).join("")}}`,
    cssRules: rules,
  });

  assert.deepEqual(
    usedCssRules(
      [
        { cssText: "@layer theme, base;" },
        group("@layer theme", [style("html{--x:1}"), style(".gone{--y:2}")]),
        group("@layer base", [style(".gone{color:red}")]),
        style(".a::before{content:''}"),
        style(".a:is(.b){color:red}"),
        style(".gone:hover{color:red}"),
        style(".odd!{color:red}"),
        group("@media print", [style(".a{display:none}"), style(".gone{display:none}")]),
        group("@media (width >= 48rem)", [style(".gone{display:flex}")]),
        { cssText: "@font-face{font-family:A}" },
        {
          cssText: "@keyframes spin{to{rotate:1turn}}",
          cssRules: [{ cssText: "to{rotate:1turn}" }],
        },
      ],
      matches,
    ),
    [
      "@layer theme, base;",
      "@layer theme {\nhtml{--x:1}\n}",
      "@layer base {}",
      ".a::before{content:''}",
      ".a:is(.b){color:red}",
      ".odd!{color:red}",
      "@media print {\n.a{display:none}\n}",
      "@font-face{font-family:A}",
      "@keyframes spin{to{rotate:1turn}}",
    ],
  );
});

test("inlined styles cannot close their style element", () => {
  assert.equal(
    styleElementText('.a::after{content:"</style><script>x</script>"} .b{}</STYLE >'),
    '.a::after{content:"<\\/style><script>x</script>"} .b{}<\\/STYLE >',
  );
});

test("nothing that runs or navigates reaches the printer", () => {
  const document = page(`<!doctype html><html><head>
    <base href="https://evil.test/"><meta http-equiv="refresh" content="0;url=https://evil.test">
    <meta charset="utf-8"><script>alert(1)</script><link rel="stylesheet" href="/a.css">
    </head><body onload="alert(1)">
    <h1 onclick="alert(1)" ONMOUSEOVER="alert(1)">Réservation</h1>
    <iframe src="https://evil.test"></iframe><object data="x.swf"></object><embed src="x.swf">
    <svg><a href="javascript:alert(1)"><text>x</text></a></svg>
    <a href=" java\tscript:alert(1)">a</a><a href="/dashboard/customers">b</a>
    <form action="javascript:alert(1)"><button formaction="JAVASCRIPT:alert(1)">c</button></form>
    <img src="/files/logo.png" srcset="/files/logo@2x.png 2x">
    </body></html>`);
  const root = document.documentElement;
  sanitizePrintableTree(root, PAGE_URL);
  const html = root.outerHTML;

  for (const selector of [
    "script",
    "iframe",
    "object",
    "embed",
    "base",
    "link",
    "meta[http-equiv]",
  ]) {
    assert.equal(root.querySelector(selector), null, selector);
  }
  assert.ok(root.querySelector("meta[charset]"), "the charset stays");
  assert.doesNotMatch(html, /\son[a-z]+=/i);
  assert.doesNotMatch(html, /javascript/i);
  assert.match(html, /<h1>Réservation<\/h1>/);
  assert.equal(
    root.querySelector('a[href$="customers"]')?.getAttribute("href"),
    "https://app.louez.test/dashboard/customers",
  );
  const image = root.querySelector("img");
  assert.equal(image?.getAttribute("src"), "https://app.louez.test/files/logo.png");
  assert.equal(image?.hasAttribute("srcset"), false);
});

test("a script inside an SVG goes too", () => {
  const document = page("<!doctype html><html><body><svg></svg><p>after</p></body></html>");
  document
    .querySelector("svg")
    ?.append(document.createElementNS("http://www.w3.org/2000/svg", "script"));
  sanitizePrintableTree(document.documentElement, PAGE_URL);
  assert.equal(document.querySelector("script"), null);
  assert.ok(document.querySelector("p"));
});
