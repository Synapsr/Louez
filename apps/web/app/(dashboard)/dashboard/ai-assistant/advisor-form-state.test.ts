import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { resolveAdvisorStatus, toAdvisorFormValues } from "./advisor-form-state";

describe("toAdvisorFormValues", () => {
  test("fills the optional texts and the launcher style", () => {
    assert.deepEqual(toAdvisorFormValues({ enabled: true, mode: "optional", storeContext: "" }), {
      enabled: true,
      mode: "optional",
      storeContext: "",
      welcomeMessage: "",
      displayName: "",
      // Prod's round icon until the owner picks the pill.
      launcherStyle: "icon",
    });
  });

  test("keeps saved values", () => {
    const values = toAdvisorFormValues({
      enabled: false,
      mode: "required",
      storeContext: "Rules",
      welcomeMessage: "Hi",
      displayName: "Léo",
      launcherStyle: "label",
    });
    assert.equal(values.launcherStyle, "label");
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
