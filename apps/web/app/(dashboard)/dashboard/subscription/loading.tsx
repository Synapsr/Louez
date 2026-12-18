import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import { SettingsSectionSkeleton } from "@/components/dashboard/shared/page-skeletons";

/**
 * The subscription as it lands (page.tsx): the title and the SMS button, the
 * current plan, then the add-ons.
 */
export default function SubscriptionLoading() {
  return (
    <div aria-busy="true" className="space-y-[calc(var(--space-xxl)*4/3)]">
      <PageHeaderSkeleton actions={["w-24"]} />
      <SettingsSectionSkeleton controls={["w-full", "w-full"]} />
      <SettingsSectionSkeleton controls={["w-11", "w-11"]} />
    </div>
  );
}
