import {
  ONLINE_STORE_BASE_PATH,
  ONLINE_STORE_SECTIONS,
  type OnlineStoreSection,
} from "./online-store.constants";

const isOnlineStoreSection = (value: string): value is OnlineStoreSection =>
  (ONLINE_STORE_SECTIONS as readonly string[]).includes(value);

/**
 * The section an editor URL points at: `/online-store/home` → `home`.
 * Null for the editor root, an unknown segment, or a path outside the editor.
 */
export const getOnlineStoreSectionFromPathname = (pathname: string): OnlineStoreSection | null => {
  if (!pathname.startsWith(`${ONLINE_STORE_BASE_PATH}/`)) return null;

  const segment = pathname.slice(ONLINE_STORE_BASE_PATH.length + 1).split(/[/?#]/)[0] ?? "";

  return isOnlineStoreSection(segment) ? segment : null;
};

/**
 * Fields drawn in another section than their place in the values: the
 * store's website is kept with the social links but edited with the
 * store's identity.
 */
const FIELD_SECTION_OVERRIDES: Readonly<Record<string, OnlineStoreSection>> = {
  "contact.social.website": "identity",
};

/**
 * The section that draws a field, from its path in the form values:
 * `home.announcementHref` → `home`, `contact.social.website` → `identity`.
 * Null for a path outside the five sections.
 */
export const getOnlineStoreSectionFromFieldName = (
  fieldName: string,
): OnlineStoreSection | null => {
  const override = FIELD_SECTION_OVERRIDES[fieldName];
  if (override) return override;

  const root = fieldName.split(/[.[]/)[0] ?? "";

  return isOnlineStoreSection(root) ? root : null;
};

/** The sections drawing at least one of these fields, in rail order. */
export const listOnlineStoreSectionsOfFields = (
  fieldNames: readonly string[],
): OnlineStoreSection[] => {
  const sections = new Set(fieldNames.map(getOnlineStoreSectionFromFieldName));

  return ONLINE_STORE_SECTIONS.filter((section) => sections.has(section));
};

/**
 * Where a refused save sends the merchant: the section on screen when it
 * has an error itself, else the first section with one in rail order.
 * Null when no section has an error.
 */
export const resolveOnlineStoreErrorSection = ({
  errorSections,
  current,
}: {
  errorSections: readonly OnlineStoreSection[];
  current: OnlineStoreSection;
}): OnlineStoreSection | null =>
  errorSections.includes(current) ? current : (errorSections[0] ?? null);
