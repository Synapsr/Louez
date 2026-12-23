import { signingErrors } from "@louez/api/contracts/signing";
import { getClientIp } from "@louez/api/services";
import { signatureDate } from "@louez/api/services/signed-documents";
import { openSigningLink, signWithLink } from "@louez/api/services/signing-links";
import type { SupportedLocale } from "@louez/types";
import type { SigningLinkSubmitInput } from "@louez/validations";

import { renderContractForSigning } from "@/lib/pdf/generate";
import { renderInspectionForSigning } from "@/lib/pdf/generate-inspection";

/**
 * The customer signs through a link: their signature is printed on the PDF of
 * the document as it stands, rendered before the write, then recorded with that
 * PDF as the document's new version (`signWithLink`), which checks under the
 * reservation's lock that nothing changed since the page showed it.
 */
export async function submitLinkSignature(
  token: string,
  input: SigningLinkSubmitInput,
  headers: Headers,
): Promise<{ documentId: string; reservationId: string; inspectionId: string | null }> {
  const link = await openSigningLink(token);
  if (!link) throw signingErrors.linkNotFound(token.slice(0, 21));
  if (link.status !== "active") throw signingErrors.linkClosed(link.id, link.status);

  const locale: SupportedLocale = input.locale;
  const signedAt = signatureDate();
  const ip = getClientIp(headers);
  const signatureIp = ip === "unknown" ? null : ip;
  const rendered =
    link.documentType === "contract"
      ? await renderContractForSigning(link.reservationId, {
          locale,
          signature: {
            signedAt,
            signatureMethod: "signing_link",
            signatureIp,
            drawnSignature: { signerName: input.signerName, image: input.signature },
          },
        })
      : link.inspectionId
        ? await renderInspectionForSigning(link.inspectionId, {
            locale,
            signature: {
              signedAt,
              signatureIp,
              image: input.signature,
              signerName: input.signerName,
            },
          })
        : null;
  if (!rendered) throw signingErrors.linkNotFound(link.id);
  // Changed since the page showed it: read again before signing.
  if (rendered.contentHash !== input.openedHash) {
    throw signingErrors.documentStale(link.reservationId);
  }

  const { documentId } = await signWithLink(
    token,
    {
      openedHash: input.openedHash,
      signerName: input.signerName,
      image: input.signature,
      ip: signatureIp,
      signedAt,
    },
    { ...rendered, locale },
  );
  return { documentId, reservationId: link.reservationId, inspectionId: link.inspectionId };
}
