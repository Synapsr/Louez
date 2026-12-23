import { cache } from "react";

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ORPCError } from "@orpc/server";
import { getTranslations } from "next-intl/server";

import { serverApi } from "@/lib/api/server-api";
import { getStorePageTitle } from "@/lib/instance-branding";
import { getCurrentStore } from "@/lib/store-context";

import { PreparationSheetDocument } from "./preparation-sheet-document";

// Reads the session and the active store: request-bound, like every dashboard page.
export const instant = false;

interface PreparationSheetPageProps {
  params: Promise<{ id: string }>;
}

/** The sheet, read once per request for the metadata and the page. */
const loadSheet = cache(async (id: string) =>
  (await serverApi()).reservations.getPreparationSheet({ id }).catch((error: unknown) => {
    // Another store's id, or one that is not an id at all.
    if (error instanceof ORPCError && (error.status === 404 || error.code === "BAD_REQUEST")) {
      return null;
    }
    throw error;
  }),
);

export const generateMetadata = async ({
  params,
}: PreparationSheetPageProps): Promise<Metadata> => {
  const t = await getTranslations("dashboard.reservations.preparationSheet");
  const store = await getCurrentStore();
  const sheet = store ? await loadSheet((await params).id) : null;
  const pageTitle = sheet ? t("metaTitle", { number: sheet.reservation.number }) : t("title");
  // Outside the dashboard layout, so the store's name is added here.
  return { title: getStorePageTitle(pageTitle, store) };
};

/**
 * The printable preparation sheet of a reservation: what the team takes out
 * of the stock to hand it over (`reservations.getPreparationSheet`). It sits
 * in its own route group, outside the dashboard's chrome, so the page prints
 * as a document.
 */
const PreparationSheetPage = async ({ params }: PreparationSheetPageProps) => {
  if (!(await getCurrentStore())) redirect("/onboarding");

  const sheet = await loadSheet((await params).id);
  if (!sheet) notFound();

  return <PreparationSheetDocument sheet={sheet} />;
};

export default PreparationSheetPage;
