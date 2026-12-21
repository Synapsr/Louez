import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getLocale } from "next-intl/server";

import {
  isHandoffRefusedInNativeApp,
  isNativeAppRequest,
} from "@louez/api/platform/native-app-policy";
import {
  continueHandoff,
  handoffDonePath,
  handoffPath,
  launchHandoff,
  readHandoffLink,
} from "@louez/api/services/handoffs";

import { auth } from "@/lib/auth";
import { handoffPorts, postedRevision, redirectTo, toLogin } from "@/lib/handoffs/handoff-response";
import { isSameOriginPost } from "@/lib/util.active-store-link";

import { env } from "@/env";

/**
 * The user continues a handoff to the provider, from its page's form. Only
 * from this app's pages (Origin, and Sec-Fetch-Site when sent), so another
 * site cannot start the step with the user's cookie; a link preview that
 * only loads the page starts nothing. The step's user, still allowed in the
 * store, goes to the provider; anyone else back to the page, which says why.
 * A step asked for again since the page showed it goes back to the page,
 * which shows it again. Inside the Louez app, a step that is a purchase (the
 * card Louez bills) goes back to its page unchanged, which says it is not here.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const origins = [new URL(env.NEXT_PUBLIC_APP_URL).origin, request.nextUrl.origin];
  if (!isSameOriginPost(request.headers, origins)) {
    return new NextResponse(null, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const { token } = await params;
  const page = handoffPath(token);

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return toLogin(page, 303);

  if (isNativeAppRequest(request.headers)) {
    const checked = await readHandoffLink(token, userId);
    if (checked.row && isHandoffRefusedInNativeApp(checked.row.kind)) {
      return redirectTo(page, 303);
    }
  }

  const revision = postedRevision(await request.formData());
  if (revision === null) return redirectTo(`${page}?changed=1`, 303);
  const continued = await continueHandoff(token, userId, revision);
  if (!continued.ok && continued.reason === "changed") {
    return redirectTo(`${page}?changed=1`, 303);
  }
  if (!continued.ok || !continued.state) return redirectTo(page, 303);

  const launch = await launchHandoff({
    row: continued.row,
    state: continued.state,
    userId,
    locale: await getLocale(),
    ports: handoffPorts,
  });
  if (launch.ok) return redirectTo(launch.redirect, 303);
  // A provider that did not answer: the same link may try again.
  if (launch.retryable) return redirectTo(`${page}?retry=1`, 303);
  return redirectTo(handoffDonePath(continued.row.id), 303);
}
