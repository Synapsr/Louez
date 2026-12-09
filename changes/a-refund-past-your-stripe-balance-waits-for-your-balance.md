---
type: changed
---

## A refund past your Stripe balance waits for your balance

If your Stripe account is one the platform covers, such as an Express account, the platform can no longer advance a refund your available Stripe balance does not cover. When you refund an online payment for more than that balance, the refund dialog says your balance does not cover it and the refund button stays greyed out. When your balance holds something, a button refunds that amount now instead: it fills in the amount, and you confirm it as any refund. To refund your new payments past your balance, move to your own Stripe account: the dialog links to your payment settings, where you can switch without pausing your payments. Payments already taken stay on your current account, and their refunds still come out of its balance. When other stores you don't manage share that Stripe account, the dialog doesn't show its balance, and a refund it doesn't cover is still refused. Refunds you are already sending count against your balance until Stripe makes them, so two refunds sent at the same moment, even on two reservations, cannot together go past it. When Stripe does not tell your balance, the dialog asks you to try again in a moment, and nothing is refunded.

Stripe accounts you manage yourself, such as Standard accounts, are not affected: Louez still warns you and asks you to confirm, and Stripe debits your bank account.

For an integration or an agent, `refund_payment` (`POST /payments/{paymentId}/refunds`) refuses such a refund with `REFUND_EXCEEDS_AVAILABLE_BALANCE`, whose `details` give the available balance, the amount requested and the currency, before any approval is asked or used, and answers `REFUND_BALANCE_UNAVAILABLE`, which you can retry, when Stripe does not tell the balance or the account. An approval already given stays valid for its hour: nothing was refunded, and you can carry it out once your balance covers it, or ask for a smaller amount.
