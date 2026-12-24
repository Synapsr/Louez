import type { ContractSignatureMethod, SignedDocumentType, Transaction } from "@louez/db";
import type { SupportedLocale } from "@louez/types";

/** The document of a reservation a customer signs. */
export type SignedDocumentTarget =
  | { type: Extract<SignedDocumentType, "contract">; reservationId: string }
  | {
      type: Exclude<SignedDocumentType, "contract">;
      reservationId: string;
      inspectionId: string;
    };

/** The signature a PDF prints. */
export interface SignatureToPrint {
  /** Second-precise (`signatureDate`): what the reservation stores. */
  signedAt: Date;
  method: ContractSignatureMethod;
  ip: string | null;
  /** The signature drawn on a device, with the name signed under; none for terms accepted online. */
  drawn: { signerName: string; image: string } | null;
}

/** A document's PDF, rendered with the signature it prints. */
export interface RenderedSignedDocument {
  /** The fingerprint of what it printed, the signature aside (`fingerprint`). */
  contentHash: string;
  number: string;
  fileName: string;
  /** A `data:application/pdf;base64,` URL. */
  fileUrl: string;
  locale: SupportedLocale;
}

/**
 * The documents a customer signs, as the app reads and renders them (apps/web
 * lib/signing/document-snapshot.ts): the page, its PDF and the signed version
 * come from one snapshot of the document, and its fingerprint covers all of
 * it but the signature. A signature is recorded only when the snapshot read in
 * its transaction gives the fingerprint of the PDF it keeps.
 */
export interface SignedDocumentsPort {
  /**
   * The fingerprint of the document as the transaction reads it, after the
   * reservation's lock: the state the signature commits on. Null when the
   * document is gone.
   */
  fingerprint: (tx: Transaction, target: SignedDocumentTarget) => Promise<string | null>;
  /** The document's PDF as it stands, in the language given, with the signature. Null when it is gone. */
  render: (
    target: SignedDocumentTarget,
    options: { locale: SupportedLocale; signature: SignatureToPrint },
  ) => Promise<RenderedSignedDocument | null>;
}
