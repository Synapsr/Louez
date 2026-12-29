import { z } from "zod";

import { slugTakenDetailsSchema } from "@louez/api/contracts/stores";

const suggestionSchema = slugTakenDetailsSchema.shape.suggestions.element;
const listedSchema = z.object({ suggestions: z.array(z.unknown()) });

/**
 * The free addresses a `STORE_SLUG_TAKEN` refusal names, each one a valid
 * store address as it is (a pick takes it unchanged), once each; the others
 * are left out.
 */
export function readSlugSuggestions(details: unknown): string[] {
  const listed = listedSchema.safeParse(details).data?.suggestions ?? [];
  const valid = listed.flatMap((suggestion) => {
    const parsed = suggestionSchema.safeParse(suggestion);
    return parsed.success ? [parsed.data] : [];
  });
  return [...new Set(valid)];
}
