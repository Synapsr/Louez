import assert from "node:assert/strict";
import { test } from "node:test";

import { withChannelLink } from "./util.share-message";

const base = "https://ar-mor.louez.io";
const channel = "https://ar-mor.louez.io?via=whatsapp";

test("the bare store link in the message becomes the channel's", () => {
  assert.equal(
    withChannelLink(`Louez chez nous : ${base}. À bientôt !`, base, channel),
    `Louez chez nous : ${channel}. À bientôt !`,
  );
});

test("a longer address pasted in the message is left as typed", () => {
  const message = `Le vélo : ${base}/products/velo et la boutique ${base}`;
  assert.equal(
    withChannelLink(message, base, channel),
    `Le vélo : ${base}/products/velo et la boutique ${channel}`,
  );
  assert.equal(
    withChannelLink(`Promo : ${base}?code=ETE`, base, channel),
    `Promo : ${base}?code=ETE\n${channel}`,
  );
});

test("without the bare link, the channel's link is added at the end", () => {
  assert.equal(withChannelLink("Venez louer !  ", base, channel), `Venez louer !\n${channel}`);
});
