import assert from "node:assert/strict";
import { test } from "node:test";

import { getEmailTranslations } from "./i18n";
import type { ManualEmailRenderContext } from "./manual-reservation-email-core";
import { composeCustomerNoticePreview } from "./util.customer-notice-preview";

const context: ManualEmailRenderContext = {
  store: { name: "Ar Mor", settings: { country: "FR", currency: "EUR", timezone: "Europe/Paris" } },
  customer: { firstName: "Anna", lastName: "Le Gall", email: "anna@example.com" },
  reservation: {
    id: "res_1",
    number: "R-42",
    startDate: "2030-06-01T08:00:00.000Z",
    endDate: "2030-06-05T18:00:00.000Z",
    totalAmount: "120.00",
    depositAmount: "200.00",
    currency: "EUR",
    items: [],
    locale: "en",
  },
  reservationUrl: "https://ar-mor.example/account/reservations/res_1",
  logoUrl: null,
  showPaymentCta: false,
  contractSigned: true,
};

test("a notice speaks the language the customer booked in", () => {
  const { subject } = composeCustomerNoticePreview(context, {
    kind: "paymentRequest",
    amount: 50,
    description: "Rental",
    currency: "EUR",
  });
  assert.equal(
    subject,
    `${getEmailTranslations("en").paymentRequest.subject.replace("{number}", "R-42")} - Ar Mor`,
  );
});

test("a refusal takes the store's own subject when it has one", () => {
  const withContent = {
    ...context,
    notificationContent: { requestRejected: { subject: "Désolé pour {number}" } },
  };
  assert.equal(
    composeCustomerNoticePreview(withContent, { kind: "requestRejected", reason: "Complet" })
      .subject,
    "Désolé pour R-42",
  );
  assert.equal(
    composeCustomerNoticePreview(context, { kind: "requestRejected" }).subject,
    `${getEmailTranslations("en").requestRejected.subject.replace("{number}", "R-42")} - Ar Mor`,
  );
});
