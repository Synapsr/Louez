import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import { SettingsSectionSkeleton } from "@/components/dashboard/shared/page-skeletons";

/**
 * The account as it lands (page.tsx): one reading column laid out as the
 * settings, the title, then its flat sections (profile, sign-in,
 * preferences, the account itself).
 */
export default function AccountLoading() {
  return (
    <div aria-busy="true" id="settings-content" className="mx-auto w-full max-w-3xl space-y-xxl">
      <PageHeaderSkeleton />
      <SettingsSectionSkeleton controls={["w-full", "w-full", "w-full"]} />
      <SettingsSectionSkeleton controls={["w-full", "w-11"]} />
      <SettingsSectionSkeleton controls={["w-full"]} />
      <SettingsSectionSkeleton controls={["w-full", "w-full"]} />
    </div>
  );
}
