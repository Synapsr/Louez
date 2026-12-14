import assert from "node:assert/strict";
import { test } from "node:test";
import { render } from "@react-email/render";
import { createElement } from "react";

import { OTPEmail } from "./templates/otp";
import { emailTextOf } from "./util.email-text";

test("the text part says what the email says, without its hidden preview or images", async () => {
  const html = await render(createElement(OTPEmail, { otp: "482913", locale: "fr" }));
  const text = emailTextOf(html);

  // Headings come out in capitals, as plain text marks them.
  assert.match(text, /VOTRE CODE DE CONNEXION/);
  assert.match(text, /482913/);
  // The preview line ("482913 · Votre code de connexion") is the inbox's, not the body's.
  assert.doesNotMatch(text, /482913 · /);
  assert.doesNotMatch(text, /<[a-z]/i);
});
