import assert from "node:assert/strict";
import { test } from "node:test";

import { nativeAnalyticsProperties } from "./analytics";

test("a browser is the web", () => {
  assert.deepEqual(
    nativeAnalyticsProperties({
      htmlPlatform: null,
      bridge: null,
      userAgent: "Mozilla/5.0 Safari",
    }),
    { platform: "web" },
  );
});

test("inside the app: its platform and version, from the page or the user agent", () => {
  assert.deepEqual(
    nativeAnalyticsProperties({
      htmlPlatform: "ios",
      bridge: { platform: "ios", appVersion: "1.3.0" },
      userAgent: "Mozilla/5.0 LouezApp/1.2.0 (ios; protocol 1)",
    }),
    { platform: "ios", native_app_version: "1.3.0" },
  );
  assert.deepEqual(
    nativeAnalyticsProperties({
      htmlPlatform: null,
      bridge: null,
      userAgent: "Mozilla/5.0 (Linux; Android 16) LouezApp/1.2.0 (android; protocol 1)",
    }),
    { platform: "android", native_app_version: "1.2.0" },
  );
});
