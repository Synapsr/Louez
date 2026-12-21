/**
 * What the dashboard assistant hands its AI provider about a store's renters:
 * who they are (their name, or their company), never how to reach them (e-mail,
 * phone, postal address) nor the card saved for a deposit. A user who needs
 * those reads them in the dashboard, through the links of the answer, or asks
 * for that one customer (`get_customer`).
 */

type RenterIdentity = {
  id: string;
  customerType: "individual" | "business";
  firstName: string;
  lastName: string;
  companyName: string | null;
};

export function renterForAssistant(customer: RenterIdentity): RenterIdentity {
  const { id, customerType, firstName, lastName, companyName } = customer;
  return { id, customerType, firstName, lastName, companyName };
}

/** One entry of a reservation's history, as the API reads it. */
type ActivityEntry = {
  description: string | null;
  metadata: unknown;
  user: { name: string | null; email: string; image: string | null } | null;
};

/**
 * An entry of the history: what happened, when, and the team member's name.
 * Its text and details go, as they name whom an e-mail or a text message
 * went to (`metadata.to`).
 */
function activityForAssistant<E extends ActivityEntry>(entry: E) {
  const { description: _text, metadata: _details, user, ...happened } = entry;
  return { ...happened, user: user && { name: user.name } };
}

/**
 * A reservation's details without its renter's contact details or saved
 * card, its history without the addresses it names.
 */
export function reservationForAssistant<
  R extends {
    customer: RenterIdentity | null;
    stripePaymentMethodId: string | null;
    activity?: readonly ActivityEntry[];
  },
>(reservation: R) {
  const { customer, stripePaymentMethodId: _savedCard, activity, ...details } = reservation;
  return {
    ...details,
    customer: customer && renterForAssistant(customer),
    ...(activity && { activity: activity.map((entry) => activityForAssistant(entry)) }),
  };
}
