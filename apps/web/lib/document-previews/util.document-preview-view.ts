/** How the gallery shows its documents; kept in the URL as the reviewer moves between them. */
export interface DocumentPreviewView {
  /** The store's own words in every email that carries them. */
  storeNote: boolean;
  /** An email client that forces its dark mode, as the Gmail and Outlook apps do. */
  forcedDark: boolean;
}

const NOTE_PARAM = "note";
const DARK_PARAM = "dark";

export const readDocumentPreviewView = (params: {
  get: (name: string) => string | null;
}): DocumentPreviewView => ({
  storeNote: params.get(NOTE_PARAM) === "1",
  forcedDark: params.get(DARK_PARAM) === "1",
});

export const writeDocumentPreviewView = (params: URLSearchParams, view: DocumentPreviewView) => {
  if (view.storeNote) params.set(NOTE_PARAM, "1");
  if (view.forcedDark) params.set(DARK_PARAM, "1");
  return params;
};

/**
 * A forced dark mode recolours the whole message; inverting the page and
 * turning the hues back is the closest a browser gets. Photos and logos are
 * turned back too, as the apps leave images alone.
 */
const FORCED_DARK_STYLE =
  "<style>html{filter:invert(1) hue-rotate(180deg);background:#fff}img{filter:invert(1) hue-rotate(180deg)}</style>";

export const withForcedDark = (html: string) =>
  html.replace("</head>", `${FORCED_DARK_STYLE}</head>`);
