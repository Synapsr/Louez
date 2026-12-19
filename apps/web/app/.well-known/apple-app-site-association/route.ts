import { z } from "zod";

import { env } from "@/env";

import { associationList, nativeAssociation } from "../util.native-app";

const appleAppIds = associationList(z.string().regex(/^[A-Z0-9]{10}(?:\.[A-Za-z0-9-]+){2,}$/));

// Public discovery for Apple credentials and dashboard universal links.
export function GET(request: Request): Response {
  const { data: apps } = appleAppIds.safeParse(env.NATIVE_APP_IOS_APP_IDS);
  return nativeAssociation(
    request,
    apps && {
      webcredentials: { apps },
      applinks: {
        details: [{ appIDs: apps, components: [{ "/": "/dashboard" }, { "/": "/dashboard/*" }] }],
      },
    },
  );
}
