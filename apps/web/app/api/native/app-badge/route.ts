import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import type { NativeAppBadge } from "@/lib/native/app-badge";
import { pendingRequestCount } from "@/lib/native/app-badge.server";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * The Louez app's icon badge (components/native/use-native-app-badge.ts): the
 * signed-in user's pending requests over every store they belong to, as a
 * push counts them. Only the session's own user, never a store's other members.
 */
export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const body: NativeAppBadge = { pendingReservations: await pendingRequestCount(userId) };
  return NextResponse.json(body, { headers: NO_STORE });
}
