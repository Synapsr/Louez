import { ReeentLogo } from "./reeent-logo";

/**
 * Rich-text tag for messages that name reeent as `<reeent>reeent</reeent>`, so every
 * surface brands it the same way: the name is drawn as reeent's logo, never typed in a
 * font, at the x-height of the Inter text around it and on its baseline.
 * Use as `t.rich("key", reeentRichTags)`.
 */
export const reeentRichTags = {
  reeent: () => <ReeentLogo className="inline-block h-[0.71em] w-[3.116em] align-[-0.033em]" />,
};
