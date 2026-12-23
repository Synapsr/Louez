/**
 * The one currency a set of stores counts in, or null when they differ: a
 * sum across stores in several currencies has no currency of its own.
 */
export const sharedCurrencyOf = (currencies: Iterable<string>): string | null => {
  const distinct = new Set(currencies);
  return distinct.size === 1 ? [...distinct][0] : null;
};
