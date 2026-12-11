import type { SearchParams } from "nuqs/server";

import { serverApi } from "@/lib/api/server-api";
import { getCurrentStore } from "@/lib/store-context";

import { ReservationArchiveContent } from "./reservation-archive-content";
import { archiveListInput, loadArchiveQuery } from "./util.archive-query";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface ReservationArchivePageProps {
  searchParams: Promise<SearchParams>;
}

export default async function ReservationArchivePage({
  searchParams,
}: ReservationArchivePageProps) {
  const store = await getCurrentStore();
  if (!store) return null;

  const input = archiveListInput(await loadArchiveQuery(searchParams));
  const api = await serverApi();
  // The same call as the archive's query, so the client takes it as its first page.
  const [initialData, archive] = await Promise.all([
    api.reservations.list(input),
    api.reservations.listArchiveYears({}),
  ]);

  return (
    <ReservationArchiveContent
      initialInput={input}
      initialData={initialData}
      years={archive.years}
      timezone={archive.timezone}
    />
  );
}
