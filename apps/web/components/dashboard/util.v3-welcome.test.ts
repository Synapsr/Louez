import assert from "node:assert/strict";
import { test } from "node:test";

import { dismissNoticeInput } from "@louez/api/contracts/dismissed-notices";

import { findWhatsNewAnnouncement, V3_RELEASE } from "@/lib/whats-new.constants";

import { isV3WelcomeReplay, shouldShowV3Welcome } from "./util.v3-welcome";

const launch = Date.parse(`${V3_RELEASE.date}T${V3_RELEASE.defaultTime}:00+01:00`);
const returningUser = { createdAt: new Date(launch - 86_400_000), dismissedNotices: null };

test("the Paris switch time includes same-day accounts that saw the previous dashboard", () => {
  const account = (createdAt: string) => ({ ...returningUser, createdAt: new Date(createdAt) });
  const morning = account("2026-12-20T10:00:00+01:00");
  assert.equal(shouldShowV3Welcome(morning, false, "09:30"), false);
  assert.equal(shouldShowV3Welcome(morning, false, "19:15"), true);
  assert.equal(shouldShowV3Welcome(account("2026-12-20T18:14:59.999Z"), false, "19:15"), true);
  assert.equal(shouldShowV3Welcome(account("2026-12-20T18:15:00Z"), false, "19:15"), false);
  assert.equal(shouldShowV3Welcome(account("2026-12-20T18:15:01Z"), false, "19:15"), false);
  assert.equal(shouldShowV3Welcome(morning, true, "19:15"), false);
  assert.equal(findWhatsNewAnnouncement(V3_RELEASE.id)?.date, "2026-12-20");
});

test("only the staging dashboard's explicit link enables a replay outside demos", () => {
  const path = "/dashboard?welcome=v3";
  const staging = "https://app.louez.app";
  assert.equal(isV3WelcomeReplay(staging, path, false), true);
  assert.equal(isV3WelcomeReplay(staging + "/", path, false), true);
  assert.equal(isV3WelcomeReplay(staging, path, true), false);
  assert.equal(isV3WelcomeReplay("https://app.louez.io", path, false), false);
  assert.equal(isV3WelcomeReplay("https://shop.example.org", path, false), false);
  for (const other of [
    null,
    "/dashboard",
    "/dashboard?welcome=1",
    "/dashboard/settings?welcome=v3",
  ]) {
    assert.equal(isV3WelcomeReplay(staging, other, false), false);
  }
});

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
      shouldShowV3Welcome(
        { ...returningUser, createdAt: new Date(date) },
        false,
        V3_RELEASE.defaultTime,
      ),
      false,
    );
  }
  assert.equal(shouldShowV3Welcome(returningUser, true), false);
  assert.equal(shouldShowV3Welcome(undefined, false), false);
});

test("the account API accepts the dismissal and it stays closed across stores", () => {
  const { noticeId } = dismissNoticeInput.parse({ noticeId: V3_RELEASE.noticeId });
  assert.equal(
    shouldShowV3Welcome({ ...returningUser, dismissedNotices: ["retired", noticeId] }, false),
    false,
  );
});
