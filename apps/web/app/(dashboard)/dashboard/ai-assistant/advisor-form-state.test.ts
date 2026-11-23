import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  resolveAdvisorMascotState,
  resolveAdvisorStatus,
  toAdvisorFormValues,
} from "./advisor-form-state";

describe("toAdvisorFormValues", () => {
  test("fills the optional texts and the launcher style", () => {
    assert.deepEqual(toAdvisorFormValues({ enabled: true, mode: "optional", storeContext: "" }), {
      enabled: true,
      mode: "optional",
      storeContext: "",
      welcomeMessage: "",
      displayName: "",
      launcherStyle: "label",
    });
  });

  test("keeps saved values", () => {
    const values = toAdvisorFormValues({
      enabled: false,
      mode: "required",
      storeContext: "Rules",
      welcomeMessage: "Hi",
      displayName: "Léo",
      launcherStyle: "icon",
    });
    assert.equal(values.launcherStyle, "icon");
    assert.equal(values.displayName, "Léo");
  });
});

describe("resolveAdvisorStatus", () => {
  test("off in the form is a pause, saved or not", () => {
    assert.equal(resolveAdvisorStatus({ enabled: false, savedEnabled: true }), "paused");
    assert.equal(resolveAdvisorStatus({ enabled: false, savedEnabled: false }), "paused");
  });

  test("on but not saved yet is pending", () => {
    assert.equal(resolveAdvisorStatus({ enabled: true, savedEnabled: false }), "pending");
  });

  test("on and saved is live", () => {
    assert.equal(resolveAdvisorStatus({ enabled: true, savedEnabled: true }), "live");
  });
});

describe("resolveAdvisorMascotState", () => {
  test("sleeps in pause whatever the balance", () => {
    assert.equal(resolveAdvisorMascotState("paused", { totalCredits: 0, low: true }), "sleep");
  });

  test("is empty at 0 credits, tired when low", () => {
    assert.equal(resolveAdvisorMascotState("live", { totalCredits: 0, low: true }), "empty");
    assert.equal(resolveAdvisorMascotState("live", { totalCredits: 3, low: true }), "tired");
    assert.equal(resolveAdvisorMascotState("pending", { totalCredits: 3, low: true }), "tired");
  });

  test("idles with a fine, unlimited or unknown balance", () => {
    assert.equal(resolveAdvisorMascotState("live", { totalCredits: 40, low: false }), "idle");
    assert.equal(resolveAdvisorMascotState("live", { totalCredits: null, low: false }), "idle");
    assert.equal(resolveAdvisorMascotState("live", null), "idle");
  });
});
