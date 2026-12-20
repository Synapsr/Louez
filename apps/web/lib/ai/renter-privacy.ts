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

/** A reservation's details without its renter's contact details or saved card. */
export function reservationForAssistant<
  R extends { customer: RenterIdentity | null; stripePaymentMethodId: string | null },
>(
  reservation: R,
): Omit<R, "customer" | "stripePaymentMethodId"> & {
  customer: RenterIdentity | null;
} {
  const { customer, stripePaymentMethodId: _savedCard, ...details } = reservation;
  return { ...details, customer: customer && renterForAssistant(customer) };
}
