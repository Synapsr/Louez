import type Stripe from "stripe";

import { stripe } from "./client";

export type ConnectedAccountPayoutStatus =
  | "paid"
  | "pending"
  | "in_transit"
  | "failed"
  | "canceled"
  | "unknown";

export interface ConnectedAccountPayout {
  id: string;
  amount: number;
  currency: string;
  status: ConnectedAccountPayoutStatus;
  createdAt: number;
  arrivalAt: number;
  destinationLast4: string | null;
}

export interface ConnectedAccountPayoutPage {
  items: ConnectedAccountPayout[];
  nextCursor: string | null;
}

/** What a connected account's balance holds in one currency, in its minor units. */
export interface ConnectedAccountBalance {
  currency: string;
  availableAmount: number;
  pendingAmount: number;
}

export interface ConnectedAccountFinances {
  balances: ConnectedAccountBalance[];
  payouts: ConnectedAccountPayout[];
  payoutsNextCursor: string | null;
}

const normalizePayoutStatus = (status: string): ConnectedAccountPayoutStatus => {
  switch (status) {
    case "paid":
    case "pending":
    case "in_transit":
    case "failed":
    case "canceled":
      return status;
    default:
      return "unknown";
  }
};

const getPayoutDestinationLast4 = (destination: Stripe.Payout["destination"]): string | null => {
  if (!destination || typeof destination === "string" || !("last4" in destination)) {
    return null;
  }

  return destination.last4 ?? null;
};

const toConnectedAccountPayout = (payout: Stripe.Payout): ConnectedAccountPayout => ({
  id: payout.id,
  amount: payout.amount,
  currency: payout.currency.toUpperCase(),
  status: normalizePayoutStatus(payout.status),
  createdAt: payout.created * 1000,
  arrivalAt: payout.arrival_date * 1000,
  destinationLast4: getPayoutDestinationLast4(payout.destination),
});

export const getConnectedAccountPayoutPage = async ({
  accountId,
  cursor,
  limit = 12,
}: {
  accountId: string;
  cursor?: string;
  limit?: number;
}): Promise<ConnectedAccountPayoutPage> => {
  const payouts = await stripe.payouts.list(
    {
      limit,
      starting_after: cursor,
      expand: ["data.destination"],
    },
    { stripeAccount: accountId },
  );
  const lastPayout = payouts.data.at(-1);

  return {
    items: payouts.data.map(toConnectedAccountPayout),
    nextCursor: payouts.has_more && lastPayout ? lastPayout.id : null,
  };
};

/** A Stripe balance by currency (upper case), available and pending added up, sorted. */
export const balancesByCurrency = (
  balance: Pick<Stripe.Balance, "available" | "pending">,
): ConnectedAccountBalance[] => {
  const byCurrency = new Map<string, ConnectedAccountBalance>();
  const entryOf = (currency: string) => {
    const key = currency.toUpperCase();
    const current = byCurrency.get(key) ?? { currency: key, availableAmount: 0, pendingAmount: 0 };
    byCurrency.set(key, current);
    return current;
  };
  for (const available of balance.available) {
    entryOf(available.currency).availableAmount += available.amount;
  }
  for (const pending of balance.pending) {
    entryOf(pending.currency).pendingAmount += pending.amount;
  }
  return [...byCurrency.values()].sort((left, right) =>
    left.currency.localeCompare(right.currency),
  );
};

/** The connected account's balance, read from Stripe. Throws when it cannot be read. */
export const getConnectedAccountBalances = async (
  accountId: string,
): Promise<ConnectedAccountBalance[]> =>
  balancesByCurrency(await stripe.balance.retrieve({ stripeAccount: accountId }));

export const getConnectedAccountFinances = async (
  accountId: string,
): Promise<ConnectedAccountFinances> => {
  const [balances, payoutPage] = await Promise.all([
    getConnectedAccountBalances(accountId),
    getConnectedAccountPayoutPage({ accountId, limit: 3 }),
  ]);

  return {
    balances,
    payouts: payoutPage.items,
    payoutsNextCursor: payoutPage.nextCursor,
  };
};
