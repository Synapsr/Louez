import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db, reservations, reservationActivity } from "@louez/db";
import { Alert, AlertDescription, AlertTitle } from "@louez/ui";
import { InfoCircleIcon } from "@louez/ui/icons";
import { getCurrentStore } from "@/lib/store-context";

export const PendingDateChangeRequests = async () => {
  const store = await getCurrentStore();
  if (!store) return null;
  const requests = await db
    .select({
      id: reservationActivity.id,
      reservationId: reservations.id,
      number: reservations.number,
    })
    .from(reservationActivity)
    .innerJoin(reservations, eq(reservations.id, reservationActivity.reservationId))
    .where(
      and(
        eq(reservations.storeId, store.id),
        inArray(reservations.status, ["confirmed", "ongoing"]),
        sql`JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.kind')) = 'return_date_request'`,
        sql`JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.status')) = 'pending'`,
      ),
    )
    .orderBy(desc(reservationActivity.createdAt));
  if (!requests.length) return null;
  const t = await getTranslations("storefront.account");
  return (
    <Alert role="status" variant="info" className="mb-xxl">
      <InfoCircleIcon />
      <AlertTitle role="heading" aria-level={2}>
        {t("dateChange.reviewTitle")} · {requests.length}
      </AlertTitle>
      <AlertDescription>
        <ul className="flex flex-wrap gap-l">
          {requests.map((request) => (
            <li key={request.id}>
              <Link
                className="text-body-m font-medium underline underline-offset-4"
                href={`/dashboard/reservations/${request.reservationId}`}
              >
                {t("reservationNumber", { number: request.number })}
              </Link>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
};
