import { reeentRichTags } from "@/components/shared/reeent-rich-tags";

/**
 * The rich-text tag of the reeent tiles' sentences: `<reeent>` is reeent's
 * logo (`reeentRichTags`: drawn, never typed, its letters in the text's own
 * colour and its r in Lueur), so a muted line (`inLine`) keeps its contrast
 * too. In a title it links to reeent when there is one to go to; the logo
 * dims on hover, since an underline does not reach a drawn name.
 */
export const reeentBannerTags = (reeentUrl: string | null, { inLine = false } = {}) => ({
  reeent: () =>
    !inLine && reeentUrl ? (
      <a
        href={reeentUrl}
        target="_blank"
        rel="noreferrer"
        // `!`: the theme underlines every link inside a paragraph (globals.css);
        // the logo is told apart by itself, so no line at all.
        className="focus-visible:ring-lueur-500 corner-s no-underline! transition-opacity hover:opacity-75 focus-visible:ring-2 focus-visible:outline-none"
      >
        {reeentRichTags.reeent()}
      </a>
    ) : (
      reeentRichTags.reeent()
    ),
});
