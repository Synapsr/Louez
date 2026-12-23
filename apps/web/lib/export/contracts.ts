import { and, asc, between, eq, inArray } from "drizzle-orm";
import { strToU8, Zip, ZipPassThrough } from "fflate";

import { listSignedDocuments, readSignedDocumentFile } from "@louez/api/services/signed-documents";
import { db, excludeTestReservations, reservations } from "@louez/db";

import { generateContract } from "@/lib/pdf/generate";
import { storedPdfBuffer } from "@/lib/pdf/util.stored-pdf";
import type { ContractExportParams } from "./types";

export interface ContractExportReservation {
  id: string;
  number: string;
}

interface ContractArchiveOptions {
  storeId: string;
  reservations: ContractExportReservation[];
  locale: ContractExportParams["locale"];
  onContractError?: (error: Error, reservation: ContractExportReservation) => void;
  onFatalError?: (error: Error) => void;
}

export async function queryContractExportReservations(
  storeId: string,
  params: ContractExportParams,
  range: { startDate: Date; endDate: Date },
): Promise<ContractExportReservation[]> {
  return db
    .select({
      id: reservations.id,
      number: reservations.number,
    })
    .from(reservations)
    .where(
      and(
        eq(reservations.storeId, storeId),
        between(reservations.startDate, range.startDate, range.endDate),
        inArray(reservations.status, params.statuses),
        // Test reservations are never exported.
        excludeTestReservations(),
      ),
    )
    .orderBy(asc(reservations.startDate), asc(reservations.number));
}

function toError(error: unknown, fallback: string): Error {
  return error instanceof Error ? error : new Error(fallback);
}

function sanitizeArchiveFileName(fileName: string, reservationId: string): string {
  const baseName = fileName.replace(/\.pdf$/i, "");
  const sanitized = baseName
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return `${sanitized || `contract-${reservationId}`}.pdf`;
}

interface ExportedContract {
  fileName: string;
  pdf: Buffer;
}

/**
 * The PDFs a reservation's contract is exported as: every version the customer
 * signed, as it was signed, oldest first; for a reservation with no signed
 * version, its contract as it stands, rendered once when there is none.
 */
async function readExportedContracts(
  storeId: string,
  reservation: ContractExportReservation,
  locale: ContractExportParams["locale"],
): Promise<ExportedContract[]> {
  const baseName =
    locale === "en" ? `contract-${reservation.number}` : `contrat-${reservation.number}`;
  const versions = (await listSignedDocuments(reservation.id))
    .filter((document) => document.type === "contract")
    .sort((a, b) => a.version - b.version);

  if (versions.length === 0) {
    const contract = await generateContract({ reservationId: reservation.id, locale });
    const pdf = contract ? storedPdfBuffer(contract) : null;
    if (!pdf) {
      throw new Error("Contract PDF is unavailable after generation");
    }
    return [{ fileName: `${baseName}.pdf`, pdf }];
  }

  const contracts: ExportedContract[] = [];
  for (const version of versions) {
    const signed = await readSignedDocumentFile(
      { storeId, reservationId: reservation.id },
      version.id,
    );
    const pdf = signed ? storedPdfBuffer(signed) : null;
    if (!pdf) {
      throw new Error(`Signed contract version ${version.version} is unavailable`);
    }
    contracts.push({ fileName: `${baseName}-v${version.version}.pdf`, pdf });
  }
  return contracts;
}

function createFailureReport(
  failures: ContractExportReservation[],
  locale: ContractExportParams["locale"],
): Uint8Array {
  const title =
    locale === "en"
      ? "Some contracts could not be exported:"
      : "Certains contrats n'ont pas pu être exportés :";
  const retry =
    locale === "en"
      ? "Try downloading these contracts individually from their reservation page."
      : "Essayez de télécharger ces contrats individuellement depuis leur réservation.";
  const lines = failures.map((reservation) => `- #${reservation.number}`);

  return strToU8([title, "", ...lines, "", retry].join("\n"));
}

export function createContractArchiveStream({
  storeId,
  reservations: exportReservations,
  locale,
  onContractError,
  onFatalError,
}: ContractArchiveOptions): ReadableStream<Uint8Array> {
  let archive: Zip | null = null;
  let cancelled = false;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      let settled = false;

      const failArchive = (error: unknown) => {
        if (settled || cancelled) return;
        settled = true;
        const resolvedError = toError(error, "Contract archive generation failed");
        onFatalError?.(resolvedError);
        archive?.terminate();
        controller.error(resolvedError);
      };

      archive = new Zip((error, chunk, final) => {
        if (error) {
          failArchive(error);
          return;
        }

        if (settled || cancelled) return;
        controller.enqueue(chunk);

        if (final) {
          settled = true;
          controller.close();
        }
      });

      void (async () => {
        const failures: ContractExportReservation[] = [];
        const fileNames = new Set<string>();

        for (const reservation of exportReservations) {
          if (cancelled) return;

          try {
            const contracts = await readExportedContracts(storeId, reservation, locale);

            for (const contract of contracts) {
              let fileName = sanitizeArchiveFileName(contract.fileName, reservation.id);
              if (fileNames.has(fileName)) {
                fileName = fileName.replace(/\.pdf$/i, `-${reservation.id.slice(-6)}.pdf`);
              }
              fileNames.add(fileName);

              const entry = new ZipPassThrough(fileName);
              archive?.add(entry);
              entry.push(new Uint8Array(contract.pdf), true);
            }
          } catch (error) {
            const resolvedError = toError(error, "Contract generation failed");
            failures.push(reservation);
            onContractError?.(resolvedError, reservation);
          }
        }

        if (failures.length > 0) {
          const report = new ZipPassThrough(
            locale === "en" ? "export-report.txt" : "rapport-export.txt",
          );
          archive?.add(report);
          report.push(createFailureReport(failures, locale), true);
        }

        archive?.end();
      })().catch(failArchive);
    },
    cancel() {
      cancelled = true;
      archive?.terminate();
    },
  });
}
