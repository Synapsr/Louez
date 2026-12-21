import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readBackendOrigin } from "./origin";

const LOCAL = "http://localhost:3000";

describe("readBackendOrigin", () => {
  it("accepts an https origin in every build", () => {
    for (const buildProfile of ["production", "testflight", "preview", "development", undefined]) {
      assert.equal(
        readBackendOrigin("https://app.louez.io", { dev: false, buildProfile }),
        "https://app.louez.io",
      );
    }
  });

  it("accepts loopback http in local and development builds, debug or release", () => {
    for (const buildProfile of ["local", "development", "development-simulator"]) {
      for (const dev of [true, false]) {
        assert.equal(readBackendOrigin(LOCAL, { dev, buildProfile }), LOCAL);
        assert.equal(
          readBackendOrigin("http://127.0.0.1:3000", { dev, buildProfile }),
          "http://127.0.0.1:3000",
        );
      }
    }
  });

  it("refuses http in preview, store and unknown profiles, even in a debug run", () => {
    for (const buildProfile of ["preview", "testflight", "production", "staging"]) {
      for (const dev of [true, false]) {
        assert.throws(
          () => readBackendOrigin(LOCAL, { dev, buildProfile }),
          /backendOrigin must use https/,
        );
      }
    }
  });

  it("accepts loopback http without a profile only in a debug run", () => {
    assert.equal(readBackendOrigin(LOCAL, { dev: true, buildProfile: undefined }), LOCAL);
    assert.throws(
      () => readBackendOrigin(LOCAL, { dev: false, buildProfile: undefined }),
      /backendOrigin must use https/,
    );
  });

  it("refuses http to any other host, even in a development build", () => {
    for (const origin of ["http://192.168.1.20:3000", "http://app.louez.io", "http://10.0.2.2"]) {
      assert.throws(
        () => readBackendOrigin(origin, { dev: true, buildProfile: "development" }),
        /backendOrigin must use https/,
      );
    }
  });

  it("refuses anything but an origin", () => {
    for (const raw of ["https://app.louez.io/dashboard", "https://app.louez.io?x=1", "", 42]) {
      assert.throws(
        () => readBackendOrigin(raw, { dev: false, buildProfile: "production" }),
        /no valid backendOrigin/,
      );
    }
    assert.throws(
      () => readBackendOrigin(undefined, { dev: false, buildProfile: "production" }),
      /no valid backendOrigin/,
    );
    assert.throws(
      () => readBackendOrigin("ftp://app.louez.io", { dev: true, buildProfile: "development" }),
      /backendOrigin must use https/,
    );
  });
});
