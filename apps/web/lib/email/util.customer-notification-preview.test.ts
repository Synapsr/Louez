import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  renderCustomerNotificationPreview,
  type CustomerNotificationPreviewEvent,
  type CustomerNotificationPreviewInput,
} from "./util.customer-notification-preview";

const store: CustomerNotificationPreviewInput["store"] = {
  name: "Ar Mor Location",
  email: "contact@armor.example",
  phone: "+33 2 98 00 00 00",
  address: "2 quai du Port, 29900 Concarneau",
  theme: { primaryColor: "#0e7490" },
  settings: { currency: "EUR", country: "FR", timezone: "Europe/Paris" },
  logoUrl: "https://cdn.example.test/logo.png",
};
const items = [
  {
    name: "Paddle géant",
    quantity: 2,
    totalPrice: 120,
    imageUrl: "https://cdn.example.test/sup.png",
  },
];
const template = {
  subject: "Votre réservation #{number} chez nous",
  emailMessage: "Pensez à prendre une pièce d'identité.",
};
const preview = (
  eventType: CustomerNotificationPreviewEvent,
  overrides: Partial<CustomerNotificationPreviewInput> = {},
) =>
  renderCustomerNotificationPreview({
    eventType,
    store,
    template,
    items,
    locale: "fr",
    now: new Date("2026-08-01T10:00:00Z"),
    ...overrides,
  });

// The events whose send carries the store's template (customer-dispatcher.ts).
const CARRIED: CustomerNotificationPreviewEvent[] = [
  "customer_request_received",
  "customer_request_accepted",
  "customer_request_rejected",
  "customer_reservation_confirmed",
  "customer_reservation_cancelled",
  "customer_reminder_pickup",
  "customer_reminder_return",
];
// …and those whose send does not, so neither does the preview.
const NOT_CARRIED: CustomerNotificationPreviewEvent[] = [
  "customer_payment_requested",
  "customer_deposit_authorization_requested",
  "customer_quote_sent",
  "customer_quote_accepted",
  "thank_you_review",
];

describe("the template preview renders the email the event sends", () => {
  for (const eventType of CARRIED) {
    test(`${eventType}: the store's message and subject, in its branding`, async () => {
      const { subject, html } = await preview(eventType);
      assert.match(html, /Pensez à prendre une pièce d&#x27;identité\./);
      assert.match(html, /#0e7490/, "the store's colour");
      assert.match(html, /Ar Mor Location/);
      assert.match(html, /cdn\.example\.test\/logo\.png/, "the store's logo");
      // The reminders keep the subject as typed, as their send does.
      assert.ok(subject.startsWith("Votre réservation #"), subject);
    });
  }

  for (const eventType of NOT_CARRIED) {
    test(`${eventType}: no message, as its send carries none`, async () => {
      const { subject, html } = await preview(eventType);
      assert.doesNotMatch(html, /pièce d&#x27;identité/);
      assert.ok(subject.endsWith(" - Ar Mor Location"), subject);
    });
  }

  test("the sample reservation lists the store's products with their photo", async () => {
    const { html } = await preview("customer_reservation_confirmed");
    assert.match(html, /Paddle géant/);
    assert.match(html, /cdn\.example\.test\/sup\.png/);
    assert.match(html, /#1042/);
  });

  test("with no template, the older email settings speak, as in the send", async () => {
    const { subject, html } = await preview("customer_request_received", {
      template: undefined,
      store: {
        ...store,
        emailSettings: {
          requestReceivedContent: { subject: "Bien reçu #{number}", message: "Réponse sous 24 h." },
        },
      },
    });
    assert.equal(subject, "Bien reçu #1042");
    assert.match(html, /Réponse sous 24 h\./);
  });

  test("a quote accepted speaks with the request-accepted settings, not its template", async () => {
    const { html } = await preview("customer_quote_accepted", {
      store: {
        ...store,
        emailSettings: { requestAcceptedContent: { message: "Merci pour votre confiance." } },
      },
    });
    assert.match(html, /Merci pour votre confiance\./);
    assert.doesNotMatch(html, /pièce d&#x27;identité/);
  });
});
