import { redirect } from "next/navigation";

import { BILLING_STATEMENTS_PATH } from "@/lib/billing/billing-routes";

/** A statement used to have its own page: an old link opens it in the statements' drawer. */
export default async function BillingStatementRedirect({
  params,
}: {
  params: Promise<{ statementId: string }>;
}) {
  const { statementId } = await params;
  redirect(`${BILLING_STATEMENTS_PATH}?statement=${encodeURIComponent(statementId)}`);
}
