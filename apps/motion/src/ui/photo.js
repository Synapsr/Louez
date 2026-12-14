// A demo product photo (apps/web/public/demo/<trade>/<name>.webp) as a cover background,
// through the classes of generated/photos.css.
import { h } from "../lib/dom.js";

/** `name` is "<trade>/<file>" without the extension, e.g. "ski/pack-sensation". */
export function photo(name, className = "") {
  return h("div.photo", { class: `photo-${name.replace("/", "-")} ${className}` });
}
