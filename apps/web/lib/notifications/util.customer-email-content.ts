import type {
  CustomerNotificationEventType,
  CustomerNotificationTemplate,
  EmailCustomContent,
} from "@louez/types";

/** The store's own words for a customer email, as the email settings saved them before templates. */
export interface LegacyCustomerEmailSettings {
  confirmationContent?: EmailCustomContent;
  rejectionContent?: EmailCustomContent;
  requestAcceptedContent?: EmailCustomContent;
  requestReceivedContent?: EmailCustomContent;
  pickupReminderContent?: EmailCustomContent;
  returnReminderContent?: EmailCustomContent;
}

// Map new event types to legacy emailSettings keys
const LEGACY_KEYS: Record<CustomerNotificationEventType, keyof LegacyCustomerEmailSettings | null> =
  {
    customer_request_received: "requestReceivedContent",
    customer_request_accepted: "requestAcceptedContent",
    customer_request_rejected: "rejectionContent",
    customer_reservation_confirmed: "confirmationContent",
    customer_reservation_cancelled: null, // No legacy mapping
    customer_reminder_pickup: "pickupReminderContent",
    customer_reminder_return: "returnReminderContent",
    customer_payment_requested: null, // No legacy mapping
    customer_deposit_authorization_requested: null, // No legacy mapping
    customer_quote_sent: null, // No legacy mapping
    // A quote accepted sends the request-accepted email, and so its saved words.
    customer_quote_accepted: "requestAcceptedContent",
    customer_partial_return: null, // No legacy mapping
  };

/**
 * Merge custom template with legacy emailSettings for backward compatibility:
 * the store's template for the event when it has one, else what the older
 * email settings saved. Shared by the dispatcher and the template preview.
 */
export function mergeTemplateWithLegacy(
  eventType: CustomerNotificationEventType,
  customTemplate: CustomerNotificationTemplate | undefined,
  emailSettings: LegacyCustomerEmailSettings | null | undefined,
): EmailCustomContent | undefined {
  // If we have new custom template, use it
  if (customTemplate) {
    return {
      subject: customTemplate.subject,
      message: customTemplate.emailMessage,
    };
  }

  // Fall back to legacy emailSettings
  const legacyKey = LEGACY_KEYS[eventType];
  return legacyKey ? emailSettings?.[legacyKey] : undefined;
}
