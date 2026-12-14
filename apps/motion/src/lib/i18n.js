// Language of a render: the HyperFrames variable `lang`, else ?lang= in the URL, else French.
export function currentLang(fallback = "fr") {
  const fromVariables = window.__hyperframes?.getVariables?.()?.lang;
  const fromUrl = new URLSearchParams(window.location.search).get("lang");
  const lang = String(fromVariables || fromUrl || fallback).toLowerCase();
  return lang === "en" ? "en" : "fr";
}

const NNBSP = " ";

/** French typography: a narrow no-break space before ? ! : ; and inside « ». */
export const frTypo = (s) =>
  s
    .replace(/\s*([?!:;])(?=\s|$)/g, `${NNBSP}$1`)
    .replace(/«\s*/g, `«${NNBSP}`)
    .replace(/\s*»/g, `${NNBSP}»`);

/** Picks the string (or list of strings) of `lang` from { fr, en }, typeset. */
export function pick(copy, lang) {
  const value = typeof copy === "string" ? copy : (copy[lang] ?? copy.fr);
  if (lang !== "fr") return value;
  return Array.isArray(value)
    ? value.map((v) => (typeof v === "string" ? frTypo(v) : v))
    : frTypo(value);
}
