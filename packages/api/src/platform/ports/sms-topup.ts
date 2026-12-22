/** Louez's sale of SMS credits, through Stripe, by the app (apps/web lib/api/sms-topup-port.ts). */
export interface SmsTopupPort {
  /** Throws `smsErrors`. */
  createCheckout: (input: {
    storeId: string;
    quantity: number;
    locale: string;
  }) => Promise<{ url: string }>;
}
