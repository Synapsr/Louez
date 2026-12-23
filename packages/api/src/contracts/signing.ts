import { CONTRACT_SIGNATURE_METHODS, SIGNED_DOCUMENT_TYPES } from "@louez/db/schema";
import { supportedLocales } from "@louez/types";
import { z } from "zod";

import { apiError } from "../platform/errors";

/**
 * What the customer signs, and how a store has it signed: a signing link,
 * opened on a tablet or a phone, shows the customer one document of one
 * reservation and takes their signature; each signature keeps the PDF they
 * read as a version of that document, never written again.
 *
 * Nothing here signs: only the customer does, on the link's page.
 */

const idSchema = z.string().min(1).max(64);

/** How long a signing link opens, from its creation. */
export const SIGNING_LINK_TTL_MINUTES = 15;

export const signedDocumentTypeSchema = z
  .enum(SIGNED_DOCUMENT_TYPES)
  .describe(
    "The document: the rental `contract`, or the `departure_inspection` or `return_inspection` report.",
  );

export const SIGNING_LINK_STATUSES = ["active", "used", "revoked", "expired"] as const;
export type SigningLinkStatus = (typeof SIGNING_LINK_STATUSES)[number];

const personSchema = z.object({ id: z.string(), name: z.string().nullable() });

export const signingLinkSchema = z.object({
  id: z.string(),
  reservationId: z.string(),
  documentType: signedDocumentTypeSchema,
  /** The inspection a report link signs; null for the contract. */
  inspectionId: z.string().nullable(),
  documentVersion: z
    .number()
    .int()
    .describe("The version the customer signs through this link: 1 for a first signature."),
  locale: z.enum(supportedLocales).describe("The language the page opens in."),
  status: z
    .enum(SIGNING_LINK_STATUSES)
    .describe(
      "`active` while it opens; `used` once the customer signed, `revoked` or `expired` otherwise.",
    ),
  createdAt: z.date(),
  expiresAt: z.date(),
  usedAt: z.date().nullable(),
  revokedAt: z.date().nullable(),
  createdBy: personSchema.nullable().describe("Who created the link."),
  /** The signed version the link recorded, once used. */
  signedDocumentId: z.string().nullable(),
});
export type SigningLinkView = z.infer<typeof signingLinkSchema>;

export const createSigningLinkInput = z.object({
  id: idSchema.describe("The reservation."),
  documentType: signedDocumentTypeSchema,
  locale: z
    .enum(supportedLocales)
    .optional()
    .describe(
      "The language the page opens in; the reservation's by default, then the store's. The customer may choose another on the page.",
    ),
});

export const createSigningLinkOutput = signingLinkSchema.extend({
  url: z
    .string()
    .describe(
      "The page the customer signs on, and the QR code's content: give it to the customer as it is.",
    ),
});
export type CreateSigningLinkOutput = z.infer<typeof createSigningLinkOutput>;

export const signingLinkInput = z.object({
  id: idSchema.describe("The reservation."),
  linkId: idSchema,
});

export const signedDocumentSchema = z.object({
  id: z.string(),
  documentType: signedDocumentTypeSchema,
  inspectionId: z.string().nullable(),
  version: z.number().int(),
  contentHash: z
    .string()
    .nullable()
    .describe(
      "The fingerprint of the document the customer signed; null for a contract stored before signed versions.",
    ),
  locale: z.string().nullable(),
  fileName: z.string(),
  signedAt: z.date(),
  signerName: z.string().nullable(),
  signatureMethod: z.enum(CONTRACT_SIGNATURE_METHODS).nullable(),
  signingLinkId: z.string().nullable(),
  initiatedBy: personSchema
    .nullable()
    .describe("Who created the signing link it was signed through."),
});
export type SignedDocumentView = z.infer<typeof signedDocumentSchema>;

export const getSignedDocumentInput = z.object({
  id: idSchema.describe("The reservation."),
  documentId: idSchema,
});

export const getSignedDocumentOutput = signedDocumentSchema.extend({
  contentBase64: z
    .string()
    .nullable()
    .describe("The PDF the customer signed, base64; null to an agent, which gives `downloadUrl`."),
  downloadUrl: z.string().describe("The PDF in the Louez dashboard, for a signed-in member."),
});

/**
 * Where the reservation's contract stands:
 * - `unsigned`: never signed;
 * - `signed`: the customer signed these terms;
 * - `outdated`: they signed, and the terms changed since: a new version is to sign.
 */
export const CONTRACT_STATUSES = ["unsigned", "signed", "outdated"] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

/** Where the reservation's contract stands, as `GET /reservations/{id}` gives it. */
export const contractStateSchema = z.object({
  status: z
    .enum(CONTRACT_STATUSES)
    .describe(
      "`unsigned` until the customer signs; `signed`; `outdated` once its terms changed after the signature, until the new version is signed.",
    ),
  version: z.number().int().describe("The version of the current terms: signed, or to sign."),
  signedDocumentVersion: z
    .number()
    .int()
    .nullable()
    .describe("The newest version the customer signed; null before any."),
  signedVersionMissing: z
    .boolean()
    .describe(
      "True for a signature recorded before Louez kept signed versions, of which no PDF was stored: the contract is rendered from the reservation as it stands, and says that its signed version was not kept.",
    ),
  signerName: z.string().nullable(),
  initiatedBy: personSchema.nullable(),
});

const LINK_CLOSED_TEXTS = {
  used: { message: "This link was already used to sign.", i18nKey: "errors.signingLinkUsed" },
  closed: {
    message: "This link no longer opens: ask the store for a new one.",
    i18nKey: "errors.signingLinkClosed",
  },
};

const INSPECTION_NOT_SIGNABLE_TEXTS = {
  missing: {
    message: "This reservation has no inspection of this type yet.",
    i18nKey: "errors.inspectionNotSignable",
  },
  draft: {
    message: "This inspection is still a draft: complete it first.",
    i18nKey: "errors.inspectionNotSignable",
  },
  signed: {
    message: "This inspection is already signed.",
    i18nKey: "errors.inspectionAlreadySigned",
  },
};

export const signingErrors = {
  /** The terms or the report changed between the customer's reading and their signature. */
  documentStale: (id: string) =>
    apiError("CONFLICT", "DOCUMENT_STALE", {
      message:
        "Not signed: the document changed since the customer opened it. Reload it, read it again, then sign.",
      i18nKey: "errors.documentStale",
      details: { id },
    }),
  linkNotFound: (id: string) =>
    apiError("NOT_FOUND", "SIGNING_LINK_NOT_FOUND", {
      message: `This reservation has no signing link ${id}.`,
      i18nKey: "errors.signingLinkNotFound",
      details: { id },
    }),
  /** The link no longer opens: used, revoked or past its time. */
  linkClosed: (id: string, status: Exclude<SigningLinkStatus, "active">) =>
    apiError("CONFLICT", "SIGNING_LINK_CLOSED", {
      ...(status === "used" ? LINK_CLOSED_TEXTS.used : LINK_CLOSED_TEXTS.closed),
      details: { id, status },
    }),
  contractAlreadySigned: (id: string) =>
    apiError("CONFLICT", "CONTRACT_ALREADY_SIGNED", {
      message: "The customer already signed the current terms of this reservation's contract.",
      i18nKey: "errors.contractAlreadySigned",
      details: { id },
    }),
  /** Signed while the rental is ahead or under way, never once it is closed. */
  contractNotSignable: (id: string) =>
    apiError("CONFLICT", "CONTRACT_NOT_SIGNABLE", {
      message: "This reservation is closed: its contract is no longer signed.",
      i18nKey: "errors.contractNotSignable",
      details: { id },
    }),
  /** A report is signed once the team completed it, and only once. */
  inspectionNotSignable: (id: string, reason: keyof typeof INSPECTION_NOT_SIGNABLE_TEXTS) =>
    apiError("CONFLICT", "INSPECTION_NOT_SIGNABLE", {
      ...INSPECTION_NOT_SIGNABLE_TEXTS[reason],
      details: { id, reason },
    }),
  signedDocumentNotFound: (id: string) =>
    apiError("NOT_FOUND", "SIGNED_DOCUMENT_NOT_FOUND", {
      message: `This reservation has no signed document ${id}.`,
      i18nKey: "errors.documentNotFound",
      details: { id },
    }),
};
