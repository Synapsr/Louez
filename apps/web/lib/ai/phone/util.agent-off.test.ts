import assert from "node:assert/strict";
import { test } from "node:test";

import type { AiPhoneSettings } from "@louez/types";

import { agentSettingsWithoutNumber } from "./util.agent-off";

const on = {
  enabled: true,
  language: "fr",
  canTakeReservations: true,
  answerMode: "always",
  recordCalls: false,
  greeting: "Bonjour",
} as unknown as AiPhoneSettings;

test("a number released or lapsed switches the agent off, its settings kept", () => {
  assert.deepEqual(agentSettingsWithoutNumber(on), { ...on, enabled: false });
});

test("nothing to write when the agent is off already or was never set up", () => {
  assert.equal(agentSettingsWithoutNumber({ ...on, enabled: false }), null);
  assert.equal(agentSettingsWithoutNumber(null), null);
  assert.equal(agentSettingsWithoutNumber(undefined), null);
});
