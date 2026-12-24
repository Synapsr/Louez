import type { SignedDocumentsPort } from "@louez/api/platform/ports/signed-documents";

import { renderContractToSign } from "@/lib/pdf/generate";
import { renderInspectionToSign } from "@/lib/pdf/generate-inspection";

import { documentFingerprint } from "./document-snapshot";

/**
 * The documents customers sign, read and rendered here for the API
 * (packages/api platform/ports/signed-documents.ts): the fingerprint and the
 * PDF both come from the document's snapshot (document-snapshot.ts).
 */
export const signedDocumentsPort: SignedDocumentsPort = {
  fingerprint: documentFingerprint,
  render: async (target, { locale, signature }) => {
    const rendered =
      target.type === "contract"
        ? await renderContractToSign(target, {
            locale,
            signature: {
              signedAt: signature.signedAt,
              signatureMethod: signature.method,
              signatureIp: signature.ip,
              drawnSignature: signature.drawn,
            },
          })
        : // A report is signed by hand, on a signing link.
          signature.drawn &&
          (await renderInspectionToSign(target, {
            locale,
            signature: {
              signedAt: signature.signedAt,
              signatureIp: signature.ip,
              image: signature.drawn.image,
              signerName: signature.drawn.signerName,
            },
          }));
    if (!rendered) return null;
    const { contentHash, number, fileName, fileUrl } = rendered;
    return { contentHash, number, fileName, fileUrl, locale };
  },
};
