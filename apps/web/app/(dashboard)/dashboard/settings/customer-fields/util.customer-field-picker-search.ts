/** Lowercase, without accents: "Pointure" and "pointure", "Été" and "ete" match. */
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const wordsOf = (value: string) =>
  normalize(value)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/**
 * Whether what is typed in "Ajouter un champ" points to an entry, read through
 * everything that describes it: its name, its example, and the concepts it
 * covers (a type's keywords: "taille", "pointure", "poids" for a number). Each
 * word typed must start a word of the entry, or the other way round past three
 * letters, so a plural or a word cut short still finds it.
 */
export const matchesPickerQuery = (query: string, haystack: readonly string[]): boolean => {
  const typed = wordsOf(query);
  if (typed.length === 0) return true;
  const words = haystack.flatMap(wordsOf);
  return typed.every((token) =>
    words.some((word) => word.startsWith(token) || (word.length > 3 && token.startsWith(word))),
  );
};
