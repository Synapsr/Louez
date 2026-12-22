import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { listCustomerFieldDefinitions } from "@louez/api/services/customer-fields";
import { hasPermission } from "@louez/utils";
import { resolveStoreCustomerFormLayout } from "@louez/validations";

import { nativeBackLinkProps } from "@/components/native/util.native-back";
import { getCurrentStore } from "@/lib/store-context";
import { resolveDashboardCreationSource } from "@/lib/openreplay/events";
import { Button } from "@louez/ui";
import {
  PageHeader,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { CustomerForm } from "../customer-form";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface NewCustomerPageProps {
  searchParams: Promise<{ source?: string | string[] }>;
}

export default async function NewCustomerPage({ searchParams }: NewCustomerPageProps) {
  const t = await getTranslations("dashboard.customers");
  const tCommon = await getTranslations("common");
  const store = await getCurrentStore();
  const { source } = await searchParams;
  const openReplaySource = resolveDashboardCreationSource(source);

  if (!store) {
    redirect("/onboarding");
  }

  const definitions = await listCustomerFieldDefinitions(store.id, {
    activeOnly: true,
    scope: "customer",
  });

  return (
    <div className="mx-auto w-full max-w-3xl space-y-xxl">
      {/* The back button stays beside the title, as before: no wrap, centred. */}
      <PageHeader className="flex-nowrap justify-start">
        <Button
          render={<Link href="/dashboard/customers" {...nativeBackLinkProps} />}
          variant="ghost"
          size="icon"
          touch
          className="-ml-m shrink-0"
          aria-label={tCommon("back")}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <PageHeaderContent>
          <PageHeaderTitle>{t("newCustomer")}</PageHeaderTitle>
          <PageHeaderDescription className="sm:text-body-l">
            {t("newCustomerDescription")}
          </PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>

      <CustomerForm
        items={resolveStoreCustomerFormLayout({
          settings: store.settings,
          scope: "customer",
          definitions,
        })}
        canCustomize={hasPermission(store.role, "manage_settings")}
        openReplaySource={openReplaySource}
      />
    </div>
  );
}
