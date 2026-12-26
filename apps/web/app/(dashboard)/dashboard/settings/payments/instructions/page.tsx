import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { getCurrentStore } from "@/lib/store-context";

import { PAYMENTS_HREF } from "../util.payment-processors";
import { PaymentInstructionsForm } from "./payment-instructions-form";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/** How customers pay the store with no processor: its own words, and its own link. */
export default async function PaymentInstructionsPage() {
  const store = await getCurrentStore();
  if (!store) redirect("/onboarding");
  const t = await getTranslations("dashboard.settings.payments");

  return (
    <SettingsPageShell
      back={{ href: PAYMENTS_HREF, label: t("title") }}
      title={t("instructions.title")}
      description={t("instructions.description")}
    >
      <PaymentInstructionsForm instructions={store.settings?.paymentInstructions ?? null} />
    </SettingsPageShell>
  );
}
