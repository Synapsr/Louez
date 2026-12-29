import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { getReceivedInvoicesPage } from "@/app/(dashboard)/dashboard/purchase-invoices/queries";
import { PurchaseInvoicesTable } from "@/app/(dashboard)/dashboard/purchase-invoices/purchase-invoices-table";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { ElectronicInvoicingNotAvailable } from "@/components/dashboard/electronic-invoicing-not-available";
import { isElectronicInvoicingEnabled } from "@/lib/invoicing/feature";
import { serverApi } from "@/lib/api/server-api";
import { getCurrentStore } from "@/lib/store-context";
import { instanceStoreRegions } from "@louez/api/services/store-regions";

import { DevResetButton } from "./dev-reset-button";
import { InvoicingFlow } from "./invoicing-flow";
import { PdpEnrollmentButton } from "./pdp-enrollment-button";
import { PdpEnrollmentResultAlert } from "./pdp-enrollment-result-alert";
import { PurchaseInvoicesDialog } from "./purchase-invoices-dialog";
import { PdpTransmissionPanel } from "./pdp-transmission-panel";
import { getSuperPdpEnrollment } from "./queries";
import { isLegalIdentityComplete, toLegalProfileFormValues } from "./util.legal-profile-form";
import { resolvePdpEnrollmentResult, resolvePdpTransmissionView } from "./util.pdp-transmission";
import type { InvoicingSetupProgress } from "./util.setup-progress";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

type InvoicingSettingsPageProps = {
  /** Set by the Super PDP OAuth routes when they send the merchant back here. */
  searchParams: Promise<{ connected?: string; error?: string }>;
};

const InvoicingSettingsPage = async ({ searchParams }: InvoicingSettingsPageProps) => {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const [t, featureEnabled] = await Promise.all([
    getTranslations("dashboard.settings.invoicing"),
    isElectronicInvoicingEnabled(store.id),
  ]);

  if (!featureEnabled) {
    return (
      <SettingsPageShell title={t("title")} description={t("description")}>
        <ElectronicInvoicingNotAvailable />
      </SettingsPageShell>
    );
  }

  const tPurchase = await getTranslations("dashboard.purchaseInvoices");
  const [{ profile }, enrollment, params] = await Promise.all([
    serverApi().then((api) => api.settings.getLegalProfile({})),
    getSuperPdpEnrollment(store.id),
    searchParams,
  ]);
  const defaultCountry = store.settings?.billingAddress?.country ?? "FR";

  const formValues = toLegalProfileFormValues(profile, defaultCountry);
  const view = resolvePdpTransmissionView({ enrollment, profile: formValues });
  const progress: InvoicingSetupProgress = {
    identityComplete: isLegalIdentityComplete(formValues),
    legalProfileSaved: profile !== null,
    emissionEnabled: formValues.invoicingEnabled,
    transmissionState: view.state,
  };
  const result = resolvePdpEnrollmentResult(params);

  const inboxPage =
    view.state === "connected"
      ? await getReceivedInvoicesPage({ page: 1, storeId: store.id })
      : null;

  const pageActions = (
    <div className="flex items-center gap-m">
      {inboxPage !== null && (
        <PurchaseInvoicesDialog>
          {inboxPage.totalCount === 0 ? (
            <p className="text-muted-foreground text-body-m">{tPurchase("empty.title")}</p>
          ) : (
            <PurchaseInvoicesTable invoices={inboxPage.invoices} />
          )}
        </PurchaseInvoicesDialog>
      )}
      {process.env.NODE_ENV === "development" && <DevResetButton />}
    </div>
  );

  return (
    <SettingsPageShell title={t("title")} description={t("description")} actions={pageActions}>
      {result && <PdpEnrollmentResultAlert result={result} />}
      {/* Keyed on the row so only its creation (first save) or deletion (dev
          reset) remounts the flow — never a mid-wizard save. */}
      <InvoicingFlow
        key={profile ? "saved" : "empty"}
        defaultCountry={defaultCountry}
        countries={instanceStoreRegions().countries}
        profile={profile}
        progress={progress}
        transmissionEnvironment={enrollment?.environment ?? null}
        transmissionPanel={<PdpTransmissionPanel enrollment={enrollment} view={view} />}
        transmissionView={view}
        transmissionAction={
          // The panel's own call to action, raised onto the intro's connection step.
          view.state === "actionRequired" ? (
            <PdpEnrollmentButton labelKey="reconnectAction" disabled={view.lockReason !== null} />
          ) : view.state === "pending" && view.canResumeEnrollment ? (
            <PdpEnrollmentButton labelKey="resumeAction" disabled={view.lockReason !== null} />
          ) : null
        }
        verificationStatus={view.verificationStatus}
      />
    </SettingsPageShell>
  );
};

export default InvoicingSettingsPage;
