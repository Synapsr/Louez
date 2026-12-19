export const SMS_TOPUP_PACKAGES = [50, 100, 250, 500] as const;

export type SmsTopupPackage = (typeof SMS_TOPUP_PACKAGES)[number];

/** Recharge prices in euro cents, shared with the checkout and the plan comparison. */
const topupPrices = {
  pro: 12,
  ultra: 7,
  pay_as_you_go: 12,
} as const;

export const SMS_TOPUP_PRICING: typeof topupPrices & Partial<Record<string, number>> = topupPrices;
export const ULTRA_INCLUDED_SMS = 500;
