import type { SignedDocumentType } from "@louez/db";

import {
  SIGNING_LINK_TTL_MINUTES,
  createSigningLinkInput,
  createSigningLinkOutput,
  getSignedDocumentInput,
  getSignedDocumentOutput,
  signingErrors,
  signingLinkInput,
  signingLinkSchema,
} from "../../contracts/signing";
import { reservationErrors } from "../../contracts/reservations";
import { apiError, platformErrors } from "../../platform/errors";
import { dashboardPath } from "../../platform/links";
import type { ProcedureScope } from "../../platform/permissions";
import { storeProcedure } from "../../platform/procedures";
import { hidesTestReservation } from "../../platform/test-reservation-visibility";
import { pdfBase64Of, readSignedDocumentFile } from "../../services/signed-documents";
import {
  createSigningLink as createLink,
  getSigningLink as getLink,
  revokeSigningLink as revokeLink,
} from "../../services/signing-links";
import { mayRead, type ProductContext } from "./product-context";

/**
 * Signing links and signed documents, on every transport: the dashboard
 * (RPC), `/api/v1/reservations/{id}/signing-links` and
 * `/signed-documents` (OpenAPI) and the `reservations_*` MCP tools. The logic
 * is in services/signing-links.ts and services/signed-documents.ts.
 *
 * Nothing here signs: a link hands the document to the customer, who signs
 * it on the link's page; a caller reads, but never writes, a signature.
 */

const RESERVATIONS_WRITE: ProcedureScope = { domain: "reservations", level: "write" };
const RESERVATIONS_READ: ProcedureScope = { domain: "reservations", level: "read" };

/**
 * The link's page and a signed PDF show the customer, and a contract its
 * payments: a caller that may read them.
 */
async function refuseUnreadable(
  context: ProductContext,
  reservationId: string,
  documentType: SignedDocumentType,
) {
  if (await hidesTestReservation(context.actor, reservationId)) {
    throw reservationErrors.notFound(reservationId);
  }
  if (!mayRead(context, "customers")) throw platformErrors.permissionDenied("customers:read");
  if (documentType === "contract" && !mayRead(context, "payments")) {
    throw platformErrors.permissionDenied("payments:read");
  }
}

const LINK_NOTE = `A link opens for ${SIGNING_LINK_TTL_MINUTES} minutes, once: the customer's signature, a revocation or a newer link for the same document closes it. It holds the document as it stood when it was made: changed since, it no longer signs (DOCUMENT_STALE), and a new link is needed. Its page shows the document and nothing else of the store's dashboard, whoever's device it opens on.`;

const READ_NOTE =
  "Needs customers read, and payments read for the contract: it prints the payments.";

export const createSigningLink = storeProcedure
  .meta({
    capability: "reservations.createSigningLink",
    scope: RESERVATIONS_WRITE,
    // The URL holds the link's secret: never stored.
    secretOutput: true,
    mcp: {
      name: "reservations_create_signing_link",
      title: "Create Signing Link",
      description: `Create the link for the customer to sign one document of a reservation themselves: its contract (documentType: contract), or its departure_inspection or return_inspection report once the team completed it. \`url\` is the customer's page, opened on a tablet handed to them or shown as a QR code. Only the customer signs, on that page: no tool signs for them. ${LINK_NOTE} locale sets the page's language (the reservation's by default); the customer may change it. Refused with CONTRACT_ALREADY_SIGNED when the customer signed the current terms, CONTRACT_NOT_SIGNABLE once the reservation is closed, INSPECTION_NOT_SIGNABLE when the report is missing, a draft or signed. ${READ_NOTE}`,
      bundle: "daily",
      effect: "overwrite",
    },
  })
  .route({
    method: "POST",
    path: "/reservations/{id}/signing-links",
    description: [
      "Creates a signing link: the page where the customer reads one document of the reservation and signs it themselves, on a tablet handed to them or from a QR code. `documentType` is `contract`, or `departure_inspection` or `return_inspection` once the team completed that report. `locale` sets the page's language (the reservation's by default, then the store's); the customer may change it on the page.",
      "",
      `${LINK_NOTE} The answer's \`url\` holds the link's secret and is given only here: show it as it is, or encode it in a QR code. \`GET /reservations/{id}/signing-links/{linkId}\` follows the link's \`status\`; \`DELETE\` revokes it.`,
      "",
      `Nothing signs through the API: the customer signs on the link's page, and their signature is recorded only on the document the link was made for (\`DOCUMENT_STALE\` otherwise). Refused with \`CONTRACT_ALREADY_SIGNED\` when the customer signed the current terms of the contract, \`CONTRACT_NOT_SIGNABLE\` once the reservation is closed, \`INSPECTION_NOT_SIGNABLE\` when the report is missing, a draft or already signed. ${READ_NOTE}`,
    ].join("\n"),
  })
  .input(createSigningLinkInput)
  .output(createSigningLinkOutput)
  .handler(async ({ context, input }) => {
    await refuseUnreadable(context, input.id, input.documentType);
    const documents = context.ports.signedDocuments;
    if (!documents) {
      throw apiError("INTERNAL_SERVER_ERROR", "NOT_AVAILABLE_TO_THIS_AGENT", {
        message: "This Louez cannot render the documents customers sign.",
      });
    }
    return createLink(
      {
        storeId: context.actor.storeId,
        userId: context.actor.credential.userId,
        storeLocale: context.store.settings?.locale,
        urls: context.ports.urls,
        documents,
      },
      { reservationId: input.id, documentType: input.documentType, locale: input.locale },
    );
  });

export const getSigningLink = storeProcedure
  .meta({
    capability: "reservations.getSigningLink",
    scope: RESERVATIONS_READ,
    mcp: {
      name: "reservations_get_signing_link",
      title: "Get Signing Link",
      description:
        "Where a signing link stands: active, used (the customer signed: signedDocumentId is the version they signed), revoked or expired, with who created it and when it expires. Without its URL, which only its creation gives.",
      bundle: "daily",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "GET",
    path: "/reservations/{id}/signing-links/{linkId}",
    description:
      "Returns a signing link of the reservation as it stands: `status` (`active`, `used`, `revoked` or `expired`), the document and version it signs, who created it, when it expires and, once used, the signed version (`signedDocumentId`). Without its URL, which only its creation gives. An id the reservation does not have answers 404 `SIGNING_LINK_NOT_FOUND`.",
  })
  .input(signingLinkInput)
  .output(signingLinkSchema)
  .handler(async ({ context, input }) => {
    if (await hidesTestReservation(context.actor, input.id)) {
      throw reservationErrors.notFound(input.id);
    }
    return getLink(context.actor.storeId, { reservationId: input.id, linkId: input.linkId });
  });

export const revokeSigningLink = storeProcedure
  .meta({
    capability: "reservations.revokeSigningLink",
    scope: RESERVATIONS_WRITE,
    mcp: {
      name: "reservations_revoke_signing_link",
      title: "Revoke Signing Link",
      description:
        "Close a signing link at once: its page no longer opens. A link already used, revoked or expired is left as it is; a signature it recorded stays. Returns the link.",
      bundle: "daily",
      effect: "overwrite",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "DELETE",
    path: "/reservations/{id}/signing-links/{linkId}",
    description:
      "Revokes a signing link: its page no longer opens. A link already used, revoked or expired is left as it is, and a signature it recorded stays. Returns the link as it stands.",
  })
  .input(signingLinkInput)
  .output(signingLinkSchema)
  .handler(async ({ context, input }) => {
    if (await hidesTestReservation(context.actor, input.id)) {
      throw reservationErrors.notFound(input.id);
    }
    return revokeLink(context.actor.storeId, { reservationId: input.id, linkId: input.linkId });
  });

/** The signed PDF in the dashboard, for a signed-in member of the store. */
export const signedDocumentPath = (reservationId: string, documentId: string) =>
  `/api/reservations/${encodeURIComponent(reservationId)}/signed-documents/${encodeURIComponent(documentId)}`;

export const getSignedDocument = storeProcedure
  .meta({
    capability: "reservations.getSignedDocument",
    scope: RESERVATIONS_READ,
    mcp: {
      name: "reservations_get_signed_document",
      title: "Get Signed Document",
      description: `A version of a document the customer signed (reservations_get lists them in signedDocuments): its version, who signed, when, how and through whose link, and the fingerprint of what they signed. The PDF is kept as it was signed, never regenerated; give the user downloadUrl to open it. ${READ_NOTE}`,
      bundle: "daily",
      annotations: { idempotentHint: true },
      // The PDF's bytes stay out of an agent's answer: the link opens it.
      answer: (output) => ({ ...output, contentBase64: null }),
    },
  })
  .route({
    method: "GET",
    path: "/reservations/{id}/signed-documents/{documentId}",
    description: `Returns a version of a document the customer signed (\`signedDocuments\` of \`GET /reservations/{id}\` lists them): its type, version, signer, date, method, the link it was signed through and who created that link, the fingerprint of the document signed (\`contentHash\`), and the PDF as it was signed (\`contentBase64\`), never regenerated: a later change of the reservation makes a new version and leaves this one as it is. \`downloadUrl\` opens it in the Louez dashboard. ${READ_NOTE} An id the reservation does not have answers 404 \`SIGNED_DOCUMENT_NOT_FOUND\`.`,
  })
  .input(getSignedDocumentInput)
  .output(getSignedDocumentOutput)
  .handler(async ({ context, input }) => {
    const file = await readSignedDocumentFile(
      { storeId: context.actor.storeId, reservationId: input.id },
      input.documentId,
    );
    if (!file) throw signingErrors.signedDocumentNotFound(input.documentId);
    await refuseUnreadable(context, input.id, file.type);
    const { fileUrl, type, ...record } = file;
    return {
      ...record,
      documentType: type,
      contentBase64: pdfBase64Of(fileUrl),
      downloadUrl: context.ports.urls.dashboard(
        dashboardPath(context.store, signedDocumentPath(input.id, input.documentId)),
      ),
    };
  });
