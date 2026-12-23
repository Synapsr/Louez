import type { UnitAttributes } from '@louez/types';

import { apiErrorKey } from '@/lib/orpc/errors';

export const formatUnitAttributes = (attributes: UnitAttributes | null) => {
  if (!attributes) {
    return null;
  }

  const entries = Object.entries(attributes).filter(([, value]) =>
    value.trim(),
  );
  if (entries.length === 0) {
    return null;
  }

  return entries.map(([key, value]) => `${key}: ${value}`).join(' · ');
};

type TranslateError = ((key: string) => string) & {
  has: (key: string) => boolean;
};

/** The translated message of a failed procedure call, or the generic one. */
export const getApiErrorMessage = (
  error: unknown,
  translateError: TranslateError,
) => {
  const key = apiErrorKey(error);
  return key && translateError.has(key)
    ? translateError(key)
    : translateError('generic');
};
