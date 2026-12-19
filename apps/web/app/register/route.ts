import { authDoorHref } from "@/app/(auth)/login/_components/util.auth-door";

/** The old sign-up address: kept as a permanent redirect to /signup, query included. */
export function GET(request: Request) {
  return new Response(null, {
    status: 308,
    headers: {
      Location: authDoorHref("/signup", new URL(request.url).searchParams),
      "Cache-Control": "no-store",
    },
  });
}
