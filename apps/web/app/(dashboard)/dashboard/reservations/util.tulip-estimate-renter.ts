/** The renter Tulip is shown in a quote, as the manual reservation's preview builds it. */
export interface TulipEstimateRenter {
  customerType: "individual";
  companyName: null;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
}

/**
 * A stand-in renter for the price of a new reservation's cover before its
 * customer is chosen: the store itself, as an individual. Tulip's preview
 * needs a renter, but its premium follows the products and the dates, not who
 * rents, so the amount is an estimate the form labels as such. The creation
 * still quotes with the real customer. Without a contact e-mail on the store,
 * there is nothing to send: no estimate.
 */
export function buildTulipEstimateRenter(store: {
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  country: string;
}): TulipEstimateRenter | null {
  const email = store.email?.trim();
  if (!email) return null;
  return {
    customerType: "individual",
    companyName: null,
    firstName: store.name.trim() || "Estimation",
    lastName: "Estimation",
    email,
    phone: store.phone?.trim() ?? "",
    address: store.address?.trim() ?? "",
    city: "",
    postalCode: "",
    country: store.country,
  };
}
