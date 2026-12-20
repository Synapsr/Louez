import { fromZonedTime } from "date-fns-tz";
import { z } from "zod";

import { parseDismissedNotices } from "@louez/api/contracts/dismissed-notices";

import { env } from "@/env";
import { V3_RELEASE } from "@/lib/whats-new.constants";

const replayPath = z.literal("/dashboard?welcome=v3");

/** Only this explicit staging link can replay the tour regardless of account history. */
export const isV3WelcomeReplay = (appUrl: string, path: string | null, isDemo: boolean): boolean =>
  !isDemo &&
  new URL(appUrl).origin === "https://app.louez.app" &&
  replayPath.safeParse(path).success;

/** New accounts have only ever known V3. A returning account may own several stores. */
export const shouldShowV3Welcome = (
  user: { createdAt: Date; dismissedNotices: unknown } | undefined,
  isDemo: boolean,
  releaseTime = env.LOUEZ_V3_RELEASE_TIME || V3_RELEASE.defaultTime,
): boolean =>
  !isDemo &&
  !!user &&
  user.createdAt < fromZonedTime(`${V3_RELEASE.date}T${releaseTime}:00`, "Europe/Paris") &&
  !parseDismissedNotices(user.dismissedNotices).includes(V3_RELEASE.noticeId);
