import { sha256, stableStringify } from "@louez/api/platform/hash";
import type { SignedDocumentTarget } from "@louez/api/platform/ports/signed-documents";

import {
  readContractContent,
  type ContractContent,
  type DocumentReader,
} from "@/lib/pdf/contract-content";
import { readInspectionContent, type InspectionContent } from "@/lib/pdf/inspection-content";

/**
 * A document a customer signs, as one snapshot: what its page shows, what its
 * PDF prints and what its fingerprint covers all come from it, so the three
 * never differ. The fingerprint covers all of it but the signature and the
 * language: the same document read in another language is the same document.
 */
export type DocumentSnapshot =
  | { type: "contract"; content: ContractContent }
  | { type: "inspection"; content: InspectionContent };

/** The target's document as the reader reads it now; null when it is gone or not numbered yet. */
export async function readDocumentSnapshot(
  executor: DocumentReader,
  target: SignedDocumentTarget,
): Promise<DocumentSnapshot | null> {
  if (target.type === "contract") {
    const content = await readContractContent(executor, target.reservationId);
    return content ? { type: "contract", content } : null;
  }
  const content = await readInspectionContent(executor, target.inspectionId);
  return content && content.reservationId === target.reservationId
    ? { type: "inspection", content }
    : null;
}

/** The snapshot's fingerprint: SHA-256 hex of its canonical JSON. */
export const snapshotFingerprint = (snapshot: DocumentSnapshot): string =>
  sha256(stableStringify(snapshot));

/** The fingerprint of the target's document as the reader reads it now. */
export async function documentFingerprint(
  executor: DocumentReader,
  target: SignedDocumentTarget,
): Promise<string | null> {
  const snapshot = await readDocumentSnapshot(executor, target);
  return snapshot ? snapshotFingerprint(snapshot) : null;
}
