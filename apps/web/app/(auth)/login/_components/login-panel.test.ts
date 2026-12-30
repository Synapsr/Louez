import assert from "node:assert/strict";
import { test } from "node:test";

import { LOGIN_SKY_MATTER } from "./login-panel";

// The sign-in sky (/login, /signup, /change-password) softens the grain every other sky wears at
// 32 % and blurs its poster a little, the still as the live sky's, never its canvas.

test("the sign-in sky wears a 20 % grain over a poster blurred by 8 px", () => {
  assert.deepEqual(LOGIN_SKY_MATTER.split(" ").toSorted(), [
    "[--sky-grain:0.2]",
    "[--sky-poster-blur:8px]",
  ]);
});
