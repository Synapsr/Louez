import { VERIFICATION_KICKOFF_PROMPT } from "@louez/validations";

/** Display rules shared by the conversations list, the conversation sheet and
 * the reservation card. Pure: no React, no translations. */

const SUMMARY_KEY = "summary";
const CALLBACK_MESSAGE_KEY = "message";
const CALLBACK_NUMBER_KEY = "callbackNumber";

/** Placeholder address the voice agent gives a caller who did not spell an email. */
const PLACEHOLDER_EMAIL_DOMAIN = "@phone.invalid";

export type ConversationOutcome = "converted" | "validated" | "not_converted";

/** Converted (a reservation exists) beats validated (the AI checked the cart). */
export function getConversationOutcome(conversation: {
  reservationId: string | null;
  validatedAt: Date | string | null;
}): ConversationOutcome {
  if (conversation.reservationId) return "converted";
  if (conversation.validatedAt) return "validated";
  return "not_converted";
}

/** A call where only the agent's greeting was recorded: the caller hung up or never spoke. */
export function isSilentCall(conversation: {
  channel: "web" | "phone";
  messageCount: number;
}): boolean {
  return conversation.channel === "phone" && conversation.messageCount <= 1;
}

/** m:ss for a call length in seconds. */
export function formatCallDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

/** The voice agent writes a non-deliverable address for callers without an email. */
export function isPlaceholderCustomerEmail(email: string | null | undefined): boolean {
  return Boolean(email?.toLowerCase().endsWith(PLACEHOLDER_EMAIL_DOMAIN));
}

/** Fact keys the agents write with a fixed name, shown with the app's own labels. */
export type KnownFactKey =
  | "firstName"
  | "lastName"
  | "email"
  | "startDate"
  | "endDate"
  | "product"
  | "message"
  | "callbackNumber";

const KNOWN_FACT_KEYS: Record<string, KnownFactKey> = {
  firstname: "firstName",
  lastname: "lastName",
  email: "email",
  startdate: "startDate",
  enddate: "endDate",
  product: "product",
  message: "message",
  callbacknumber: "callbackNumber",
};

const KNOWN_FACT_ORDER: KnownFactKey[] = [
  "firstName",
  "lastName",
  "email",
  "startDate",
  "endDate",
  "product",
  "message",
  "callbackNumber",
];

const factRank = (label: FactLabel) =>
  label.kind === "known" ? KNOWN_FACT_ORDER.indexOf(label.key) : KNOWN_FACT_ORDER.length;

export type FactLabel = { kind: "known"; key: KnownFactKey } | { kind: "free"; text: string };

export type FactValue =
  | { kind: "text"; text: string }
  | { kind: "date"; date: Date; hasTime: boolean };

export type CollectedFact = { id: string; label: FactLabel; value: FactValue };

const QUOTES = /["'“”«»‘’`]/g;

/** "\"nombre_personnes\"" → "Nombre personnes", "eventDate" → "Event date". */
export function prettifyFactKey(key: string): string {
  const spaced = key
    .replace(QUOTES, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function normalizeKey(key: string): string {
  return key
    .replace(QUOTES, "")
    .replace(/[\s_-]+/g, "")
    .toLowerCase();
}

export function getFactLabel(key: string): FactLabel {
  const known = KNOWN_FACT_KEYS[normalizeKey(key)];
  return known ? { kind: "known", key: known } : { kind: "free", text: prettifyFactKey(key) };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

/** ISO dates written by the agents become real dates; anything else stays text. */
export function parseFactValue(value: string): FactValue {
  const trimmed = value.trim();
  if (ISO_DATE.test(trimmed)) {
    const date = new Date(`${trimmed}T00:00:00Z`);
    if (!Number.isNaN(date.getTime())) return { kind: "date", date, hasTime: false };
  }
  if (ISO_DATE_TIME.test(trimmed)) {
    const date = new Date(trimmed);
    if (!Number.isNaN(date.getTime())) return { kind: "date", date, hasTime: true };
  }
  return { kind: "text", text: value };
}

export type CollectedDataView = {
  summary: string | null;
  callback: { message: string | null; number: string | null } | null;
  facts: CollectedFact[];
};

/**
 * Split what an agent collected into its summary, the callback request the
 * voice agent took (message + number to call back) and the other facts.
 * With `separateCallback: false` the callback keys stay among the facts.
 */
export function getCollectedDataView(
  collectedData: Record<string, string> | null,
  { separateCallback }: { separateCallback: boolean },
): CollectedDataView {
  const data = collectedData ?? {};
  const message = data[CALLBACK_MESSAGE_KEY]?.trim() || null;
  const number = data[CALLBACK_NUMBER_KEY]?.trim() || null;
  const callback = separateCallback && (message || number) ? { message, number } : null;

  const facts = Object.entries(data)
    .filter(([key, value]) => {
      if (key === SUMMARY_KEY || !value?.trim()) return false;
      if (callback && (key === CALLBACK_MESSAGE_KEY || key === CALLBACK_NUMBER_KEY)) return false;
      return true;
    })
    .map(([key, value]) => ({ id: key, label: getFactLabel(key), value: parseFactValue(value) }))
    // The stored JSON comes back in no meaningful order: known keys first, in reading order.
    .sort((a, b) => factRank(a.label) - factRank(b.label));

  return { summary: data[SUMMARY_KEY]?.trim() || null, callback, facts };
}

type TranscriptMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: Date | string;
};

/**
 * Hide the internal verification kickoff, and show the speaker and time only
 * when the speaker or the minute changes.
 */
export function groupTranscript<T extends TranscriptMessage>(
  messages: T[],
): Array<T & { showMeta: boolean }> {
  const visible = messages.filter(
    (message) => !(message.role === "user" && message.content === VERIFICATION_KICKOFF_PROMPT),
  );
  return visible.map((message, index) => {
    const previous = visible[index - 1];
    const minute = Math.floor(new Date(message.createdAt).getTime() / 60_000);
    const showMeta =
      !previous ||
      previous.role !== message.role ||
      Math.floor(new Date(previous.createdAt).getTime() / 60_000) !== minute;
    return { ...message, showMeta };
  });
}
