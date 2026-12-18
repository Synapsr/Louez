import { NextResponse } from "next/server";

import { isTrustedAuthOrigin } from "@louez/auth";

import { leaveDemo } from "@/lib/demo/leave-demo";

/** Both the dashboard and the demo storefront (a sibling subdomain) post here. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (!origin || (site !== "same-site" && !(await isTrustedAuthOrigin(origin)))) {
    return new NextResponse(null, { status: 403 });
  }
  return leaveDemo(request, "/login");
}
