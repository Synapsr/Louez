import "server-only";

import { FilesError } from "files-sdk";
import { createFilesRouter, type FilesApi } from "files-sdk/api";

import { env as authEnv } from "@louez/auth/env";

import { env } from "@/env";
import { auth } from "@/lib/auth";
import { getImageFilesWith } from "@/lib/storage/files";
import { keepReferencedImages } from "@/lib/storage/keep-referenced-images-plugin";
import { getCurrentStore } from "@/lib/store-context";
import { deleteImageUnlessReferenced, type ImageFolder } from "@/lib/uploads/image-references";

import { IMAGE_UPLOAD_CONFIG, type ImageUploadKind } from "./image-upload";
import { createPublicFilesRequest } from "./util.public-files-request";

const routers = new Map<ImageUploadKind, FilesApi>();

// Origins derive from runtime env: computed lazily so importing this module
// never throws — the prebuilt Docker image is built without NEXT_PUBLIC
// values and `next build` evaluates route modules during page-data
// collection.
const getOriginConfig = () => {
  const appUrl = new URL(env.NEXT_PUBLIC_APP_URL);
  const origins = new Set([appUrl.origin]);

  if (env.NEXT_PUBLIC_APP_DOMAIN && env.NEXT_PUBLIC_DASHBOARD_SUBDOMAIN) {
    try {
      origins.add(
        new URL(
          `${appUrl.protocol}//${env.NEXT_PUBLIC_DASHBOARD_SUBDOMAIN}.${env.NEXT_PUBLIC_APP_DOMAIN}`,
        ).origin,
      );
    } catch {
      // A malformed dashboard host only costs the extra allowed origin.
    }
  }

  return { appOrigin: appUrl.origin, allowedOrigins: [...origins] };
};

const resolveFolder = async (kind: ImageUploadKind): Promise<ImageFolder> => {
  if (kind === "avatar") {
    const session = await auth();
    if (!session?.user.id) {
      throw new FilesError("Unauthorized", "Sign in required");
    }
    return { kind, userId: session.user.id };
  }

  const store = await getCurrentStore();
  if (!store) {
    throw new FilesError("Unauthorized", "Store access required");
  }
  return { kind, storeId: store.id };
};

const keyPrefixOf = (folder: ImageFolder) =>
  folder.kind === "avatar"
    ? `users/${folder.userId}/`
    : `${folder.storeId}/${IMAGE_UPLOAD_CONFIG[folder.kind].folder}/`;

const createImageFilesRouter = (kind: ImageUploadKind) => {
  const { appOrigin, allowedOrigins } = getOriginConfig();
  // Read once per request: `authorize` scopes the request's keys to this
  // folder, and a delete looks for the records of the same owner.
  const folders = new WeakMap<Request, Promise<ImageFolder>>();
  const folderOf = (request: Request) => {
    const known = folders.get(request);
    if (known) return known;
    const folder = resolveFolder(kind);
    folders.set(request, folder);
    return folder;
  };

  const router = createFilesRouter({
    // Records share images (a duplicated product keeps the original's
    // photos), and the dashboard deletes the ones a form dropped without
    // knowing of the others: a delete keeps an image a record still uses.
    files: (request) =>
      getImageFilesWith([
        keepReferencedImages(async (key, remove) =>
          deleteImageUnlessReferenced(key, await folderOf(request), remove),
        ),
      ]),
    operations: ["upload", "url", "delete"],
    allowedOrigins,
    maxUploadSize: IMAGE_UPLOAD_CONFIG[kind].maxSize,
    secret: `louez-image-upload:${authEnv.AUTH_SECRET}`,
    authorize: async ({ operation, key, req }) => {
      // The dashboard uploads under keys the router mints (`presign`), never
      // under one the caller names: a named key could take a name only API
      // completion writes, from bytes it checked (packages/api
      // services/uploads.ts).
      if (operation === "upload" && key !== undefined) {
        throw new FilesError("Unauthorized", "Uploads take the key the server mints");
      }
      return { keyPrefix: keyPrefixOf(await folderOf(req)), disposition: "inline" };
    },
  });

  return {
    handle: (request: Request) =>
      router.handle(createPublicFilesRequest(request, allowedOrigins, appOrigin)),
  };
};

export const getImageFilesRouter = (kind: ImageUploadKind) => {
  const existing = routers.get(kind);
  if (existing) return existing;

  const router = createImageFilesRouter(kind);
  routers.set(kind, router);
  return router;
};
