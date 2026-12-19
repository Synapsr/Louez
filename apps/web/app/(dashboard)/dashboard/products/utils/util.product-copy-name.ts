/** The longest name a product may have (the API's `name` field). */
export const PRODUCT_NAME_MAX_LENGTH = 255;

/**
 * A duplicate's name: the original's, then the localized copy suffix. A name
 * near the limit is shortened first, so the copy's name stays valid.
 */
export const productCopyName = (
  name: string,
  suffix: string,
  maxLength = PRODUCT_NAME_MAX_LENGTH,
): string => {
  const room = maxLength - suffix.length - 1;
  const base = name.trim();
  const kept = base.length > room ? base.slice(0, Math.max(0, room)).trimEnd() : base;
  return `${kept} ${suffix}`;
};
