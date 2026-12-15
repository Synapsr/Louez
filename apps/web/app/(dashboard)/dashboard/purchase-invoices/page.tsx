import { redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

import { getSuperPdpEnrollment } from "@/app/(dashboard)/dashboard/settings/invoicing/queries";
import { ElectronicInvoicingNotAvailable } from "@/components/dashboard/electronic-invoicing-not-available";
import { isElectronicInvoicingEnabled } from "@/lib/invoicing/feature";
import { getCurrentStore } from "@/lib/store-context";

import { getReceivedInvoicesPage } from "./queries";
import { PurchaseInvoicesEmptyState } from "./purchase-invoices-empty-state";
import { PurchaseInvoicesNotConnected } from "./purchase-invoices-not-connected";
import { PurchaseInvoicesPagination } from "./purchase-invoices-pagination";
import { PurchaseInvoicesTable } from "./purchase-invoices-table";
import { SyncPurchaseInvoicesButton } from "./sync-purchase-invoices-button";
import {
  isPdpReceptionActive,
  parsePurchaseInvoicesPage,
  parsePurchaseInvoicesSort,
} from "./util.purchase-invoices";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

type PurchaseInvoicesPageProps = {
  searchParams: Promise<{
    page?: string;
    sort?: string;
    desc?: string;
  }>;
};

/** Inbox of the supplier invoices Super PDP delivered to this store, sorted as asked (`?sort=&desc=`). */
const PurchaseInvoicesPage = async ({ searchParams }: PurchaseInvoicesPageProps) => {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const params = await searchParams;
  const page = parsePurchaseInvoicesPage(params.page);
  const sorting = parsePurchaseInvoicesSort(params.sort, params.desc);

  const [t, featureEnabled] = await Promise.all([
    getTranslations("dashboard.purchaseInvoices"),
    isElectronicInvoicingEnabled(store.id),
  ]);

  if (!featureEnabled) {
    return (
      <div className="mx-auto max-w-6xl space-y-xxl">
        <PageHeader>
          <PageHeaderContent>
            <PageHeaderTitle>{t("title")}</PageHeaderTitle>
            <PageHeaderDescription>{t("description")}</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeader>
        <ElectronicInvoicingNotAvailable />
      </div>
    );
  }

  const isConnected = isPdpReceptionActive(await getSuperPdpEnrollment(store.id));
  const invoicesPage = isConnected
    ? await getReceivedInvoicesPage({ page, storeId: store.id, sorting })
    : null;

  return (
    <div className="mx-auto max-w-6xl space-y-xxl">
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderTitle>{t("title")}</PageHeaderTitle>
          <PageHeaderDescription>{t("description")}</PageHeaderDescription>
        </PageHeaderContent>
        {isConnected && (
          <PageHeaderActions>
            <SyncPurchaseInvoicesButton />
          </PageHeaderActions>
        )}
      </PageHeader>

      {invoicesPage === null && <PurchaseInvoicesNotConnected />}

      {invoicesPage !== null && invoicesPage.totalCount === 0 && <PurchaseInvoicesEmptyState />}

      {invoicesPage !== null && invoicesPage.totalCount > 0 && (
        <>
          <PurchaseInvoicesTable invoices={invoicesPage.invoices} />
          <PurchaseInvoicesPagination
            page={invoicesPage.page}
            pageCount={invoicesPage.pageCount}
            totalCount={invoicesPage.totalCount}
            query={{
              ...(sorting && { sort: sorting.sort, desc: String(sorting.desc) }),
            }}
          />
        </>
      )}
    </div>
  );
};

export default PurchaseInvoicesPage;
