import { NextResponse, connection } from "next/server";

// [SE-01] Intentionally public: takes no input and returns the version of the
// build now serving, already in every page's HTML. An open tab compares it with
// the one it loaded (lib/app-version) to offer a reload.
export async function GET() {
  // Answered per request, never prerendered nor cached on the way.
  await connection();
  // Inlined at build, like the tab's copy: both name the same image.
  const version = process.env.NEXT_PUBLIC_APP_VERSION || null;
  return NextResponse.json({ version }, { headers: { "Cache-Control": "no-store" } });
}
