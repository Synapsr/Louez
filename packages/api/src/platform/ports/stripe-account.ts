/** Where Stripe's onboarding sends the user back, once done or when its link expired. */
export interface StripeReturnUrls {
  returnUrl: string;
  refreshUrl: string;
}

/** What the store's Stripe account takes from the app (apps/web lib/api/stripe-account-port.ts). */
export interface StripeAccountPort {
  /**
   * Back to the payment settings, or to `next` when it is a page Stripe may come back to.
   * From the Louez app (`nativeApp`), through its return route.
   */
  onboardingReturnUrls: (input: {
    next: string | undefined;
    nativeApp: boolean;
  }) => StripeReturnUrls;
  /** Back to the payment settings of `storeId`, naming the account its move onboards. */
  migrationReturnUrls: (input: {
    storeId: string;
    accountId: string;
    nativeApp: boolean;
  }) => StripeReturnUrls;
  /** Whether the instance's Stripe key is a live one. */
  livemode: () => boolean;
}
