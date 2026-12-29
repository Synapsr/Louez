import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";

import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import { Badge } from "@louez/ui";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { serverApi } from "@/lib/api/server-api";
import { isBillingEnabled } from "@/lib/billing/mode";
import { getCurrentStore, hasPermission } from "@/lib/store-context";
import { getStorefrontUrl } from "@/lib/storefront-url";

import {
  DEPOSITS_HREF,
  PAYMENTS_HREF,
  processorLogo,
  PROCESSORS_HREF,
} from "../../util.payment-processors";
import { ProcessorPanel } from "./processor-panel";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface PaymentProcessorPageProps {
  params: Promise<{ processor: string }>;
  searchParams: Promise<{ for?: string | string[] }>;
}

/** One processor: the steps that connect it, then the account it is connected with. */
export default async function PaymentProcessorPage({
  params,
  searchParams,
}: PaymentProcessorPageProps) {
  const store = await getCurrentStore();
  if (!store) redirect("/onboarding");
  if (!hasPermission(store.role, "manage_settings") || store.demoVertical) redirect(PAYMENTS_HREF);

  const [{ processor: asked }, { for: askedFor }, api] = await Promise.all([
    params,
    searchParams,
    serverApi(),
  ]);
  const view = await api.paymentProcessors.list({});
  // Stripe by key is no choice where Louez connects Stripe itself.
  const processor = view.processors.find(({ key }) => key === asked);
  if (!processor) notFound();

  const t = await getTranslations("dashboard.settings.payments.processors");
  const { depositOnly } = PROCESSOR_MANIFESTS[processor.key];
  const isChosen = view.chosen === processor.key;
  const takesDeposits = view.chosenForDeposits === processor.key;
  const forDeposits = depositOnly || askedFor === "deposits" || (takesDeposits && !isChosen);

  return (
    <SettingsPageShell
      back={
        forDeposits
          ? { href: DEPOSITS_HREF, label: t("deposits.title") }
          : { href: PROCESSORS_HREF, label: t("listTitle") }
      }
      logo={processorLogo(processor.key)}
      title={processor.name}
      badge={
        PROCESSOR_MANIFESTS[processor.key].beta && <Badge variant="secondary">{t("beta")}</Badge>
      }
      description={t(forDeposits ? "setup.depositOnly" : "setup.description", {
        name: processor.name,
      })}
    >
      <ProcessorPanel
        processor={processor}
        use={forDeposits ? "deposits" : "payments"}
        inUse={forDeposits ? takesDeposits : isChosen}
        currency={view.currency}
        canConnect={view.canConnect}
        storeUrl={getStorefrontUrl(store.slug)}
        billed={isBillingEnabled()}
      />
    </SettingsPageShell>
  );
}
