/**
 * Every channel's link carries its own `?via=`: the bare link in the text
 * becomes the channel's one. Only the bare link: a longer address pasted in the
 * message (a product's page, a link with its own query) is left as typed.
 */
export const withChannelLink = (message: string, baseUrl: string, channelUrl: string) => {
  const escaped = baseUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Not followed by more of an address (a path, a query, a fragment, a word,
  // or a dot that goes on): a sentence's final dot or a space ends it.
  const bare = new RegExp(`${escaped}(?![\\w/?#&=%~+-]|\\.[\\w])`, "g");
  return bare.test(message)
    ? message.replace(bare, channelUrl)
    : `${message.trimEnd()}\n${channelUrl}`;
};
