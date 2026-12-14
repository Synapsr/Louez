import type { CustomerFieldType, CustomerProfileFieldKey } from "@louez/types";

/** Prefix of the control ids of the field being created ("Ajouter un champ"). */
export const DRAFT_FIELD_ID_PREFIX = "sheet-draft";

/** The new field's name input: focused once its type is picked, so the name comes right after. */
export const DRAFT_LABEL_INPUT_ID = `${DRAFT_FIELD_ID_PREFIX}-label`;

/** The type each Louez profile field reads as: its icon in the Sheet. */
export const PROFILE_FIELD_TYPES: Record<CustomerProfileFieldKey, CustomerFieldType> = {
  birthDate: "date",
  acquisitionSource: "select",
  socialLinks: "url",
};
