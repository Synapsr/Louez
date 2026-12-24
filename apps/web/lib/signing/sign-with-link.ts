import { signingErrors } from "@louez/api/contracts/signing";
import { getClientIp } from "@louez/api/services";
import { signatureDate } from "@louez/api/services/signed-documents";
import { openSigningLink, signingTarget, signWithLink } from "@louez/api/services/signing-links";
import type { SigningLinkSubmitInput } from "@louez/validations";

import { signedDocumentsPort } from "./signed-documents-port";

/**
 * The customer signs through a link: their signature is printed on the PDF of
 * the document as it stands, rendered before the write, then recorded with that
 * PDF as the document's new version (`signWithLink`), which checks under the
 * reservation's lock that the document is still the one the link was made for.
 */
export async function submitLinkSignature(
  token: string,
  input: SigningLinkSubmitInput,
  headers: Headers,
): Promise<{ documentId: string; reservationId: string; inspectionId: string | null }> {
  const link = await openSigningLink(token);
  if (!link) throw signingErrors.linkNotFound(token.slice(0, 21));
  if (link.status !== "active") throw signingErrors.linkClosed(link.id, link.status);
  const target = signingTarget(link);
  if (!target) throw signingErrors.linkNotFound(link.id);

  const signedAt = signatureDate();
  const ip = getClientIp(headers);
  const signatureIp = ip === "unknown" ? null : ip;
  const drawn = { signerName: input.signerName, image: input.signature };
  const rendered = await signedDocumentsPort.render(target, {
    locale: input.locale,
    signature: { signedAt, method: "signing_link", ip: signatureIp, drawn },
  });
  if (!rendered) throw signingErrors.linkNotFound(link.id);
  // Changed since the link was made: it no longer signs.
  if (rendered.contentHash !== link.contentHash) {
    throw signingErrors.documentStale(link.reservationId);
  }

  const { documentId } = await signWithLink(
    token,
    { ...drawn, ip: signatureIp, signedAt },
    rendered,
    signedDocumentsPort,
  );
  return { documentId, reservationId: link.reservationId, inspectionId: link.inspectionId };
}
