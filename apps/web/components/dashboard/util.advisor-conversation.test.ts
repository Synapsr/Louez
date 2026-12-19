import assert from "node:assert/strict";
import test from "node:test";

import { VERIFICATION_KICKOFF_PROMPT } from "@louez/validations";

import {
  formatCallDuration,
  getCollectedDataView,
  getConversationOutcome,
  getFactLabel,
  groupTranscript,
  isPlaceholderCustomerEmail,
  isSilentCall,
  parseFactValue,
  prettifyFactKey,
} from "./util.advisor-conversation";

test("outcome: a reservation wins over a validation", () => {
  assert.equal(
    getConversationOutcome({ reservationId: "r", validatedAt: new Date() }),
    "converted",
  );
  assert.equal(
    getConversationOutcome({ reservationId: null, validatedAt: new Date() }),
    "validated",
  );
  assert.equal(getConversationOutcome({ reservationId: null, validatedAt: null }), "not_converted");
});

test("a call with only the greeting is silent, a chat never is", () => {
  assert.equal(isSilentCall({ channel: "phone", messageCount: 1 }), true);
  assert.equal(isSilentCall({ channel: "phone", messageCount: 0 }), true);
  assert.equal(isSilentCall({ channel: "phone", messageCount: 19 }), false);
  assert.equal(isSilentCall({ channel: "web", messageCount: 1 }), false);
});

test("call duration is m:ss", () => {
  assert.equal(formatCallDuration(0), "0:00");
  assert.equal(formatCallDuration(6), "0:06");
  assert.equal(formatCallDuration(160), "2:40");
  assert.equal(formatCallDuration(325.7), "5:25");
});

test("the voice agent's placeholder address is recognised", () => {
  assert.equal(isPlaceholderCustomerEmail("caller-33612345678@phone.invalid"), true);
  assert.equal(isPlaceholderCustomerEmail("caller-unknown@PHONE.INVALID"), true);
  assert.equal(isPlaceholderCustomerEmail("lea@example.com"), false);
  assert.equal(isPlaceholderCustomerEmail(null), false);
});

test("free keys lose quotes and separators, keep the AI's words", () => {
  assert.equal(prettifyFactKey('"événement"'), "Événement");
  assert.equal(prettifyFactKey("nombre_personnes"), "Nombre personnes");
  assert.equal(prettifyFactKey("date_evenement"), "Date evenement");
  assert.equal(prettifyFactKey("eventDate"), "Event date");
  assert.equal(prettifyFactKey("type-lieu"), "Type lieu");
});

test("the voice agent's fixed keys map to app labels", () => {
  assert.deepEqual(getFactLabel("firstName"), { kind: "known", key: "firstName" });
  assert.deepEqual(getFactLabel("EndDate"), { kind: "known", key: "endDate" });
  assert.deepEqual(getFactLabel("CallbackNumber"), { kind: "known", key: "callbackNumber" });
  assert.deepEqual(getFactLabel("start_date"), { kind: "known", key: "startDate" });
  assert.deepEqual(getFactLabel("materiel"), { kind: "free", text: "Materiel" });
});

test("ISO values become dates, other values stay text", () => {
  const dateTime = parseFactValue("2026-07-23T18:00:00+02:00");
  assert.equal(dateTime.kind, "date");
  assert.equal(dateTime.kind === "date" && dateTime.hasTime, true);
  assert.equal(dateTime.kind === "date" && dateTime.date.toISOString(), "2026-07-23T16:00:00.000Z");

  const dateOnly = parseFactValue("2027-03-13");
  assert.equal(dateOnly.kind === "date" && dateOnly.hasTime, false);
  assert.equal(dateOnly.kind === "date" && dateOnly.date.toISOString(), "2027-03-13T00:00:00.000Z");

  assert.deepEqual(parseFactValue("10 avril 2027"), { kind: "text", text: "10 avril 2027" });
  assert.deepEqual(parseFactValue("+33612345678"), { kind: "text", text: "+33612345678" });
});

test("the callback request leaves the facts only where it has its own block", () => {
  const data = {
    summary: " Loan loue deux enceintes. ",
    nom: "Loan Talvat",
    message: "Rappeler pour les dates",
    callbackNumber: "+33612345678",
    vide: "  ",
  };

  const sheet = getCollectedDataView(data, { separateCallback: true });
  assert.equal(sheet.summary, "Loan loue deux enceintes.");
  assert.deepEqual(sheet.callback, { message: "Rappeler pour les dates", number: "+33612345678" });
  assert.deepEqual(
    sheet.facts.map((fact) => fact.id),
    ["nom"],
  );

  const card = getCollectedDataView(data, { separateCallback: false });
  assert.equal(card.callback, null);
  assert.deepEqual(
    card.facts.map((fact) => fact.id),
    ["message", "callbackNumber", "nom"],
  );

  const voice = getCollectedDataView(
    {
      endDate: "2026-07-23T18:00:00+02:00",
      nom: "x",
      firstName: "Loan",
      email: "e",
      lastName: "T",
    },
    { separateCallback: true },
  );
  assert.deepEqual(
    voice.facts.map((fact) => fact.id),
    ["firstName", "lastName", "email", "endDate", "nom"],
  );

  assert.deepEqual(getCollectedDataView(null, { separateCallback: true }), {
    summary: null,
    callback: null,
    facts: [],
  });
});

test("transcript: kickoff hidden, meta only when the speaker or the minute changes", () => {
  const at = (time: string) => new Date(`2026-11-19T16:${time}Z`);
  const grouped = groupTranscript([
    { id: "1", role: "user", content: "Bonjour", createdAt: at("19:05") },
    { id: "2", role: "assistant", content: "Bonjour !", createdAt: at("19:20") },
    { id: "3", role: "assistant", content: "Autre chose ?", createdAt: at("19:40") },
    { id: "k", role: "user", content: VERIFICATION_KICKOFF_PROMPT, createdAt: at("19:50") },
    { id: "4", role: "assistant", content: "Vérifié", createdAt: at("20:10") },
    { id: "5", role: "user", content: "Merci", createdAt: at("20:30") },
  ]);
  assert.deepEqual(
    grouped.map((message) => [message.id, message.showMeta]),
    [
      ["1", true],
      ["2", true],
      ["3", false],
      ["4", true],
      ["5", true],
    ],
  );
});
