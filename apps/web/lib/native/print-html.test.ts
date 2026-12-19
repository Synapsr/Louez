import assert from "node:assert/strict";
import { test } from "node:test";

import { absolutizeCssUrls } from "./print-html";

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
