import assert from "node:assert/strict";
import { test } from "node:test";

import { dismissNoticeInput } from "@louez/api/contracts/dismissed-notices";

import { V3_RELEASE } from "@/lib/whats-new.constants";

import { shouldShowV3Welcome, V3_WELCOME_NOTICE_ID } from "./util.v3-welcome";

const launch = Date.parse(V3_RELEASE.at);
const returningUser = { createdAt: new Date(launch - 1), dismissedNotices: null };

test("the redesign is explained to returning users, even if they dismissed other notices", () => {
  assert.equal(shouldShowV3Welcome(returningUser, false), true);
  assert.equal(
    shouldShowV3Welcome({ ...returningUser, dismissedNotices: ["agent-assistant"] }, false),
    true,
  );
});

test("accounts created at or after launch, demos and missing accounts skip the dialog", () => {
  for (const date of [launch, launch + 86_400_000]) {
    assert.equal(
      shouldShowV3Welcome({ ...returningUser, createdAt: new Date(date) }, false),
      false,
    );
  }
  assert.equal(shouldShowV3Welcome(returningUser, true), false);
  assert.equal(shouldShowV3Welcome(undefined, false), false);
});

test("the account API accepts the dismissal and it stays closed across stores", () => {
  const { noticeId } = dismissNoticeInput.parse({ noticeId: V3_WELCOME_NOTICE_ID });
  assert.equal(
    shouldShowV3Welcome({ ...returningUser, dismissedNotices: ["retired", noticeId] }, false),
    false,
  );
});
