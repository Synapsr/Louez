import {
  type DismissibleNoticeId,
  parseDismissedNotices,
} from "@louez/api/contracts/dismissed-notices";

import { V3_RELEASE } from "@/lib/whats-new.constants";

export const V3_WELCOME_NOTICE_ID = "v3-welcome" satisfies DismissibleNoticeId;

/** New accounts have only ever known V3. A returning account may own several stores. */
export const shouldShowV3Welcome = (
  user: { createdAt: Date; dismissedNotices: unknown } | undefined,
  isDemo: boolean,
): boolean =>
  !isDemo &&
  !!user &&
  user.createdAt.getTime() < Date.parse(V3_RELEASE.at) &&
  !parseDismissedNotices(user.dismissedNotices).includes(V3_WELCOME_NOTICE_ID);
