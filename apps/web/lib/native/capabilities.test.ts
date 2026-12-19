import assert from "node:assert/strict";
import { test } from "node:test";

import { defaultFileMode, filenameFromResponse, isSameOriginDownloadUrl } from "./capabilities";

const origin = "https://app.louez.test";

test("the app may only have the page fetch this origin's file routes", () => {
  assert.equal(isSameOriginDownloadUrl("/api/export/customers", origin), true);
  assert.equal(isSameOriginDownloadUrl(`${origin}/api/calendar/ics`, origin), true);
  assert.equal(isSameOriginDownloadUrl("/dashboard/settings", origin), false);
  assert.equal(isSameOriginDownloadUrl("https://evil.test/api/export/customers", origin), false);
});

test("a download keeps the name its answer gives", () => {
  const named = (disposition: string) =>
    filenameFromResponse(
      new Response(null, { headers: { "content-disposition": disposition } }),
      "file",
    );
  assert.equal(named(`attachment; filename="contrat-42.pdf"`), "contrat-42.pdf");
  assert.equal(named("attachment; filename*=UTF-8''r%C3%A9servations.csv"), "réservations.csv");
  assert.equal(filenameFromResponse(new Response(null), "fallback.pdf"), "fallback.pdf");
});

test("a PDF opens in the preview, anything else in the share sheet", () => {
  assert.equal(defaultFileMode("application/pdf"), "preview");
  assert.equal(defaultFileMode("text/csv; charset=utf-8"), "share");
});
