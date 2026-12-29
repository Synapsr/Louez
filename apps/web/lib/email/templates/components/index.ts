export { Callout } from "./callout";
export { CtaButton } from "./cta-button";
export { DetailRow } from "./detail-row";
export { stripLabelColon } from "./util.label";
export { resolveCustomContent } from "./custom-content";
export { EmailHeading } from "./email-heading";
export { EmailText } from "./email-text";
export { FooterNote } from "./footer-note";
export { InfoCard, InfoCardItem } from "./info-card";
export { ItemsTable, type EmailItem, type ItemsTableTotal } from "./items-table";
export { PaymentInstructions, type EmailPaymentInstructions } from "./payment-instructions";
export { ReservationPeriod } from "./reservation-period";
export { ReservationPlaces } from "./reservation-places";
export {
  getReservationEmailPlaces,
  getReservationLegPlaces,
  type ReservationEmailPlacesSource,
} from "./util.reservation-email-places";
export {
  getReservationEmailTotals,
  type ReservationEmailAmounts,
} from "./util.reservation-email-totals";
export { Signature } from "./signature";
export { StoreNote } from "./store-note";
export { DEFAULT_PRIMARY_COLOR, emailTheme, styles } from "./theme";
