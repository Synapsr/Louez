import { connection } from "next/server";
import { z } from "zod";

import { env } from "@/env";

import { associationList, nativeAssociation, nativeLinkComponents } from "../util.native-app";

const appleAppIds = associationList(z.string().regex(/^[A-Z0-9]{10}(?:\.[A-Za-z0-9-]+){2,}$/));

// Public discovery for Apple credentials and the universal links of the app's pages.
// connection() keeps the answer out of the build's prerender: the build has
// neither the deployment's env nor its host, and would serve a 404 for good.
export async function GET(request: Request): Promise<Response> {
  await connection();
  const { data: apps } = appleAppIds.safeParse(env.NATIVE_APP_IOS_APP_IDS);
  return nativeAssociation(
    request,
    apps && {
      webcredentials: { apps },
      applinks: {
        details: [{ appIDs: apps, components: nativeLinkComponents() }],
      },
    },
  );
}
