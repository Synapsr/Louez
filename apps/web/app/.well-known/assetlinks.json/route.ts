import { connection } from "next/server";
import { z } from "zod";

import { env } from "@/env";

import { associationList, nativeAssociation } from "../util.native-app";

const androidApp = z.object({
  package_name: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]\w*(?:\.[a-zA-Z]\w*)+$/),
  sha256_cert_fingerprints: associationList(
    z
      .string()
      .toUpperCase()
      .regex(/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/),
  ),
});

// Public discovery for Android App Links and credential sharing.
// connection() keeps the answer out of the build's prerender: the build has
// neither the deployment's env nor its host, and would serve a 404 for good.
export async function GET(request: Request): Promise<Response> {
  await connection();
  const { data: app } = androidApp.safeParse({
    package_name: env.NATIVE_APP_ANDROID_PACKAGE,
    sha256_cert_fingerprints: env.NATIVE_APP_ANDROID_SHA256,
  });
  return nativeAssociation(
    request,
    app && [
      {
        relation: [
          "delegate_permission/common.handle_all_urls",
          "delegate_permission/common.get_login_creds",
        ],
        target: { namespace: "android_app", ...app },
      },
    ],
  );
}
