import { updateOnlineStoreInputSchema } from "@louez/validations";

import {
  checkStoreSlugInput,
  checkStoreSlugOutput,
  completeStorefrontImageUploadInput,
  createStorefrontImageUploadInput,
  uploadStorefrontImageInput,
  updateAppearanceInput,
  updateAppearanceOutput,
  updateOnlineStoreOutput,
  updateSlugInput,
  updateSlugOutput,
} from "../../contracts/online-store";
import {
  completeImageUploadOutput,
  createImageUploadOutput,
  UPLOAD_IMAGE_MAX_BODY_BYTES,
} from "../../contracts/uploads";
import { onlineStoreLinks } from "../../platform/links";
import type { ProcedureScope } from "../../platform/permissions";
import { storeProcedure } from "../../platform/procedures";
import { withSetupMark } from "../../platform/setup-analytics";
import {
  checkCurrentStoreSlug,
  updateAppearance,
  updateOnlineStore,
  updateStoreSlug,
  type SlugChangePreview,
} from "../../services/online-store";
import { completeImageUpload, createImageUpload, uploadImage } from "../../services/uploads";
import { confirmUnderLock } from "./product-context";
import { settingsActor } from "./settings-context";

/**
 * The online store, on every transport: the dashboard's online store editor
 * (RPC), `/api/v1/online-store` (OpenAPI) and the `online_store_*` MCP tools
 * of the settings bundle. The logic is in services/online-store.ts.
 */

const READ: ProcedureScope = { domain: "online_store", level: "read" };
/** The dashboard lets only members who manage settings change the online store. */
const WRITE: ProcedureScope = { domain: "online_store", level: "write", role: "manage_settings" };

/** The REST reference's own texts (`.route({ description })`), for a developer. */
const REST_KIND_NOTE =
  "`kind` is `logo` for a logo, the dark logo or the favicon (2 MB at most) and `hero` for a banner photo of the home page (5 MB at most); the file is JPEG, PNG, GIF or WebP.";

const REST_IMAGE_TARGETS =
  "`PATCH /online-store/appearance` takes that `url` (`logoUrl`, `darkLogoUrl`, `faviconUrl` or `heroImages`)";

const REST_EDITOR_LINKS_NOTE =
  "`links.dashboard` is the online store editor; once the store is online, `links.storefront` is its storefront.";

// --- Web address -------------------------------------------------------------

const checkSlugAvailability = storeProcedure
  .meta({
    capability: "online_store.checkSlugAvailability",
    scope: READ,
    mcp: {
      name: "online_store_check_slug_availability",
      title: "Check Store Address Availability",
      description:
        "Check whether this store can move to another web address (its slug) before online_store_update_slug. Answers `available`, `current` when it is the store's address already, the `reason` when it cannot (taken, reserved, invalid), and up to three free `suggestions` close to it.",
      bundle: "settings",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "GET",
    path: "/online-store/slug-availability",
    description:
      "Says whether the store can move to another web address (its slug), before `POST /online-store/slug`. Returns `available`; `current: true` when it is the store's address already; the `reason` it cannot be used (`taken`, `reserved` or `invalid`); and up to three free `suggestions` close to it. `slug` may also be a name: the suggestions are built from it. A slug is 3 to 50 lowercase letters, digits and hyphens.",
  })
  .input(checkStoreSlugInput)
  .output(checkStoreSlugOutput)
  .handler(({ context, input }) => checkCurrentStoreSlug(context.store.slug, input));

const updateSlug = storeProcedure
  .meta({
    capability: "online_store.updateSlug",
    scope: WRITE,
    sensitive: "destructive",
    mcp: {
      name: "online_store_update_slug",
      title: "Change Store Address",
      description:
        "Move the store to a new web address (its slug): the storefront's public URL changes and Louez keeps no redirect, so links to the old address stop working once the store is online. The first call answers CONFIRMATION_REQUIRED with a preview of the old and the new URL. Returns the new address and the store's links.",
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "POST",
    path: "/online-store/slug",
    description:
      "Moves the store to a new web address (its slug: 3 to 50 lowercase letters, digits and hyphens): the storefront's public URL changes and Louez keeps no redirect, so links to the old address stop working once the store is online. The store's current address is refused with `STORE_SLUG_UNCHANGED`, and an address another store has with `STORE_SLUG_TAKEN`, with free ones close to it in `details.suggestions`. On a key that asks for confirmations, it asks for a confirmation first (412 `CONFIRMATION_REQUIRED`), with a preview of the old and the new URL and whether the store is online. Returns the new and the previous slug, the storefront's new `storefrontUrl`, `oldLinksRedirect: false` and `links`: the online store editor and, once the store is online, its storefront at the new address.",
  })
  .input(updateSlugInput)
  .output(updateSlugOutput)
  .handler(async ({ context, input, path }) => {
    const { urls } = context.ports;
    const result = await updateStoreSlug(settingsActor(context), input, {
      storefrontUrl: (slug) => urls.storefront(slug, "/"),
      // The preview and its binding read the slug and the launch state under the lock.
      confirm: confirmUnderLock<SlugChangePreview>(context, path, input, (preview) => ({
        // Online, every outside link to the old address stops working: no redirect.
        consequences: preview.online ? ["deletion"] : ["change"],
        state: { previousSlug: preview.previousSlug, online: preview.online },
        details: {
          previousUrl: preview.previousUrl,
          url: preview.url,
          oldLinksRedirect: false,
          online: preview.online,
        },
      })),
    });
    return {
      slug: result.slug,
      previousSlug: result.previousSlug,
      storefrontUrl: urls.storefront(result.slug, "/"),
      oldLinksRedirect: false,
      links: onlineStoreLinks(
        urls,
        { id: context.store.id, slug: result.slug, onboardingCompleted: result.online },
        "identity",
      ),
    };
  });

// --- Look and images ---------------------------------------------------------

const updateAppearanceProcedure = storeProcedure
  .meta({
    capability: "online_store.updateAppearance",
    scope: WRITE,
    mcp: {
      name: "online_store_update_appearance",
      title: "Update Storefront Appearance",
      description:
        "Change how the storefront looks: light or dark theme, brand colour, logos, favicon, the home page's banner photos and their layout. Send only the fields to change; null removes an image. Images must be the store's own uploads: the urls online_store_upload_image or online_store_complete_image_upload return. Returns the look, with the online store editor in `links`, the URL to give the user.",
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/online-store/appearance",
    description: `Changes how the storefront looks: light or dark theme, brand colour (#RRGGBB), logo, dark logo, favicon, the home page's banner photos (5 at most, in order) and their layout, and whether the home page lists products or categories first. Send only the fields to change; null removes an image, and \`heroImages: []\` removes the banner photos. An image must be one the store uploaded (\`POST /online-store/images\`, or \`POST /online-store/image-uploads\` then \`POST /online-store/image-uploads/complete\`); another URL is refused with \`IMAGE_NOT_OWNED\`. Returns the whole look. ${REST_EDITOR_LINKS_NOTE}`,
  })
  .input(updateAppearanceInput)
  .output(updateAppearanceOutput)
  .handler(async ({ context, input }) => ({
    appearance: await updateAppearance(settingsActor(context), input),
    links: onlineStoreLinks(context.ports.urls, context.store, "identity"),
  }));

const createImageUploadProcedure = storeProcedure
  .meta({
    capability: "online_store.uploadImage",
    scope: WRITE,
    // The upload URL lets its bearer write to the store's storage: never stored.
    secretOutput: true,
    mcp: {
      name: "online_store_create_image_upload",
      title: "Start Storefront Image Upload",
      description:
        "Start uploading a logo, a favicon (kind logo) or a banner photo (kind hero): JPEG, PNG, GIF or WebP. Returns a `key` and an `upload`: send the file's bytes in that one HTTP request, as given (a PUT with its headers, or a multipart POST with its fields then the file as `file`), without an Authorization header, before `expiresAt`. online_store_complete_image_upload finishes it, with the same kind and the key.",
      bundle: "settings",
      effect: "additive",
    },
  })
  .route({
    method: "POST",
    path: "/online-store/image-uploads",
    description: [
      `Starts the upload of a storefront image. ${REST_KIND_NOTE} Send \`kind\`, the \`contentType\` and the \`size\` in bytes; a size over the kind's limit answers \`UPLOAD_TOO_LARGE\`. The upload takes three requests:`,
      "",
      "1. This one returns a `key`, an `upload` and its `expiresAt`, 10 minutes from now.",
      "2. Send the file's bytes in the one request `upload` describes, without the `Authorization` header and before `expiresAt`: with `upload.method` PUT, the bytes as the body of a PUT to `upload.url` with `upload.headers`, its `Content-Type` included; with POST, a `multipart/form-data` POST to `upload.url` with `upload.fields` first, then the file as `file`.",
      "3. `POST /online-store/image-uploads/complete` with the same `kind` and the `key` checks the file and returns its public `url`.",
      "",
      "Each call issues a new upload. `POST /online-store/images` uploads an image in one request instead.",
    ].join("\n"),
  })
  .input(createStorefrontImageUploadInput)
  .output(createImageUploadOutput)
  .handler(({ context, input }) =>
    withSetupMark(context.actor.storeId, () =>
      createImageUpload(context.ports.storage, { storeId: context.actor.storeId, ...input }),
    ),
  );

const completeImageUploadProcedure = storeProcedure
  .meta({
    capability: "online_store.uploadImage",
    scope: WRITE,
    mcp: {
      name: "online_store_complete_image_upload",
      title: "Complete Storefront Image Upload",
      description:
        "Finish a storefront image upload: reads the file sent to the key once, checks it and publishes exactly those bytes under the image's own `key`, returned with its public `url`, which online_store_update_appearance takes (logoUrl, darkLogoUrl, faviconUrl or heroImages). It changes no record and replaces no image. A file that is not a valid image of the declared type is refused and never published; the upload starts over with a new key. Completing the key again returns the same image, even if another file was sent since; simultaneous completions keep one of the files they checked.",
      bundle: "settings",
      effect: "additive",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "POST",
    path: "/online-store/image-uploads/complete",
    description: `Finishes a storefront image upload started with \`POST /online-store/image-uploads\`, once its file was sent: with the same \`kind\` and the \`key\`, reads the file once, checks those bytes (their size, and that they are an image of the declared type) and publishes exactly them under the image's own key. Returns its public \`url\`, that \`key\` (not the upload's: in the store's folder, named after the upload's id and the kind, as \`<id>-logo.png\` or \`<id>-hero.png\`), its type and its size. ${REST_IMAGE_TARGETS}. It changes nothing on the storefront. A key that is not a storefront upload of the store answers \`UPLOAD_NOT_OWNED\`; a key with no file sent yet, \`UPLOAD_NOT_FOUND\`. A file over the kind's limit (\`UPLOAD_TOO_LARGE\`) or whose bytes are not an image of the declared type (\`UPLOAD_CONTENT_INVALID\`) is refused and never published: start over with a new upload. Completing the same key again returns the same answer, even if another file was sent since; simultaneous completions keep one of the files they checked, and the type and size returned are the image's as stored.`,
  })
  .input(completeStorefrontImageUploadInput)
  .output(completeImageUploadOutput)
  .handler(({ context, input }) =>
    withSetupMark(context.actor.storeId, () =>
      completeImageUpload(
        context.ports.storage,
        { storeId: context.actor.storeId, ...input },
        context.ports.log,
      ),
    ),
  );

const uploadImageProcedure = storeProcedure
  .meta({
    capability: "online_store.uploadImage",
    scope: WRITE,
    mcp: {
      name: "online_store_upload_image",
      title: "Upload Storefront Image",
      description:
        "Upload a logo, a favicon (kind logo, 2 MB at most) or a banner photo (kind hero, 5 MB at most) in one call: JPEG, PNG, GIF or WebP. It takes the file's bytes base64 as `contentBase64`, for a file whose upload URL (online_store_create_image_upload) is out of reach, such as an image generated on the caller's machine; or a public HTTPS `imageUrl`, which Louez downloads. The type is read from the bytes. Each upload is a new image; the storefront does not change. Returns the image's public `url`, which online_store_update_appearance takes (logoUrl, darkLogoUrl, faviconUrl or heroImages).",
      bundle: "settings",
      effect: "additive",
      reach: "provider",
    },
    maxBodyBytes: UPLOAD_IMAGE_MAX_BODY_BYTES,
  })
  .route({
    method: "POST",
    path: "/online-store/images",
    description: `Uploads a storefront image in one request. ${REST_KIND_NOTE} Send \`kind\` and exactly one of \`contentBase64\`, the file's bytes in base64 (or a \`data:image/…;base64,\` URL), and \`imageUrl\`, a public HTTPS URL Louez downloads; both or neither answers \`UPLOAD_SOURCE_INVALID\`. The type is read from the bytes: with \`contentBase64\`, a \`contentType\` that does not match them answers \`UPLOAD_CONTENT_INVALID\`; with \`imageUrl\`, the type is only detected from the bytes downloaded. Bytes that are no such image answer \`UPLOAD_CONTENT_INVALID\`, and text that is not base64 answers \`UPLOAD_BASE64_INVALID\`. A URL that does not answer 200 with the image, needs more than 3 redirects, takes more than 10 seconds on one of its requests, is not HTTPS or points to a private or local address answers \`UPLOAD_URL_UNREACHABLE\`; while too many images are being downloaded, \`UPLOAD_IMPORT_BUSY\` (429, retry a few seconds later). An image over the kind's limit answers \`UPLOAD_TOO_LARGE\`. Each call stores a new image and changes nothing on the storefront. Returns the image's public \`url\`, with its key, type and size: ${REST_IMAGE_TARGETS}.`,
  })
  .input(uploadStorefrontImageInput)
  .output(completeImageUploadOutput)
  .handler(({ context, input: { kind, ...source } }) =>
    withSetupMark(context.actor.storeId, () =>
      uploadImage(
        context.ports.storage,
        { storeId: context.actor.storeId, kind, source },
        context.ports.log,
      ),
    ),
  );

// --- The editor --------------------------------------------------------------

/**
 * One save for the whole online store editor: the client sends the sections
 * it changed, the service writes them in one update.
 */
const update = storeProcedure
  .meta({
    capability: "online_store.update",
    scope: WRITE,
    mcp: {
      name: "online_store_update",
      title: "Update Online Store",
      description:
        "Save sections of the online store editor, each sent whole: identity (name, tagline and description as HTML, storefront language, logos, theme), home (banner photos and layout, announcement bar, home sections), contact (email, phone, address and coordinates, the contact page's channels, social links), legal (terms, legal notice, footer note) and seo (Google site verification, share image, allowSearchIndexing). allowSearchIndexing: false hides the store from search engines and AI assistants (every page noindex, no sitemap, no llms.txt) and takes it off the marketplace, unlisting it there if it was listed; settings_get shows it in storefront.allowSearchIndexing. A section left out stays as it is. settings_update_store_info, settings_update_legal and online_store_update_appearance change one field at a time. Returns the editor's links.",
      bundle: "settings",
      effect: "overwrite",
      reach: "public",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/online-store",
    description: [
      "Saves sections of the online store editor in one write. Each section sent replaces what it covers; a section left out stays as it is:",
      "",
      "- `identity`: the name, the tagline and the description as HTML, the storefront's language, the logos and favicon, the theme and brand colour.",
      "- `home`: the banner photos (5 at most) and their layout, whether the home page lists products or categories first, the largest discount percent the product cards show, the announcement bar and the home sections (map, reviews, reassurance).",
      "- `contact`: email, phone, address and coordinates, the contact page's channels, the social links and whether the header shows the phone.",
      "- `legal`: the terms, the legal notice, whether the contract includes the full terms, and the footer note.",
      "- `seo`: the Google site verification, the share image and `allowSearchIndexing`. `allowSearchIndexing: false` hides the store from search engines and AI assistants: every storefront page answers `noindex, nofollow`, `robots.txt` disallows the whole site, the sitemap is empty and `llms.txt` answers 404. It also keeps the store off the marketplace: a channel that lists it, or would once its checklist is complete, is withdrawn in the same write. `true` lets search engines index the storefront again; publishing on the marketplace again is the owner's own step. `GET /settings` returns it as `storefront.allowSearchIndexing`.",
      "",
      "HTML is sanitised on save; HTML nested too deep answers `TEXT_TOO_DEEP`, and a text too long once saved `TEXT_TOO_LONG`. An image must be one the store uploaded (`POST /online-store/images`, or `POST /online-store/image-uploads` then `POST /online-store/image-uploads/complete`); another URL is refused with `IMAGE_NOT_OWNED`. To change a few fields, `PATCH /settings/store-info`, `PATCH /settings/legal` and `PATCH /online-store/appearance` take only those.",
      "",
      `Returns \`success: true\`. ${REST_EDITOR_LINKS_NOTE}`,
    ].join("\n"),
  })
  .input(updateOnlineStoreInputSchema)
  .output(updateOnlineStoreOutput)
  .handler(async ({ context, input }) => ({
    ...(await updateOnlineStore(settingsActor(context), input)),
    links: onlineStoreLinks(context.ports.urls, context.store, "identity"),
  }));

export const dashboardOnlineStoreRouter = {
  update,
  checkSlugAvailability,
  updateSlug,
  updateAppearance: updateAppearanceProcedure,
  createImageUpload: createImageUploadProcedure,
  completeImageUpload: completeImageUploadProcedure,
  uploadImage: uploadImageProcedure,
};
