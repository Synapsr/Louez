import assert from "node:assert/strict";
import { test } from "node:test";

import {
  compactPhoneNumber,
  formatOpeningHoursLines,
  getVoiceAgentMascotState,
  hasChangedValues,
  voicePageView,
} from "./util.voice-agent";

const balance = (totalCredits: number | null) => ({ enabled: true, totalCredits });

test("getVoiceAgentMascotState sleeps while the agent is offline", () => {
  assert.equal(getVoiceAgentMascotState({ online: false, balance: balance(0) }), "sleep");
});

test("getVoiceAgentMascotState follows the balance while online", () => {
  assert.equal(getVoiceAgentMascotState({ online: true, balance: balance(120) }), "idle");
  assert.equal(getVoiceAgentMascotState({ online: true, balance: balance(3) }), "tired");
  assert.equal(getVoiceAgentMascotState({ online: true, balance: balance(0) }), "empty");
  assert.equal(getVoiceAgentMascotState({ online: true, balance: balance(-2) }), "empty");
});

test("getVoiceAgentMascotState stays at rest without a metered balance", () => {
  assert.equal(getVoiceAgentMascotState({ online: true }), "idle");
  assert.equal(getVoiceAgentMascotState({ online: true, balance: balance(null) }), "idle");
  assert.equal(
    getVoiceAgentMascotState({
      online: true,
      balance: { enabled: false, totalCredits: 0 },
    }),
    "idle",
  );
});

test("hasChangedValues compares values, not edit history", () => {
  const saved = { enabled: false, greeting: "", answerMode: "always" };
  assert.equal(hasChangedValues({ ...saved }, saved), false);
  assert.equal(hasChangedValues({ ...saved, enabled: true }, saved), true);
  assert.equal(hasChangedValues({ ...saved, greeting: "Bonjour" }, saved), true);
  assert.equal(hasChangedValues(saved, undefined), true);
});

test("formatOpeningHoursLines keeps open days, one line each", () => {
  assert.deepEqual(
    formatOpeningHoursLines([
      { days: "lundi – vendredi", ranges: ["09:00 – 12:00", "14:00 – 18:00"], isOpen: true },
      { days: "samedi", ranges: ["09:00 – 12:00"], isOpen: true },
      { days: "dimanche", ranges: [], isOpen: false },
    ]),
    ["lundi – vendredi 09:00 – 12:00, 14:00 – 18:00", "samedi 09:00 – 12:00"],
  );
  assert.deepEqual(formatOpeningHoursLines([]), []);
});

test("compactPhoneNumber strips display separators", () => {
  assert.equal(compactPhoneNumber("+33 1 23 45 67 89"), "+33123456789");
  assert.equal(compactPhoneNumber("+33 (0)1.23-45"), "+33012345");
  assert.equal(compactPhoneNumber(""), "");
});

test("voicePageView keeps the setup until the agent was saved on with its number", () => {
  assert.equal(voicePageView({ hasNumber: false, savedEnabled: false, justBound: false }), "setup");
  // Saved on earlier, number released since: back to choosing one.
  assert.equal(voicePageView({ hasNumber: false, savedEnabled: true, justBound: false }), "setup");
  // Number bound, agent never saved on (or saved off before this number).
  assert.equal(voicePageView({ hasNumber: true, savedEnabled: false, justBound: false }), "setup");
  // Number bound on this visit, not saved since.
  assert.equal(voicePageView({ hasNumber: true, savedEnabled: true, justBound: true }), "setup");
});

test("voicePageView manages an agent saved on with its number", () => {
  assert.equal(voicePageView({ hasNumber: true, savedEnabled: true, justBound: false }), "manage");
});
