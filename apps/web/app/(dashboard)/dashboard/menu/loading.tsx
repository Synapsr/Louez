import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import { GroupedListSectionSkeleton } from "@/components/dashboard/shared/page-skeletons";

/**
 * The Menu as it lands (page.tsx): its title, the store card, then the
 * groups of places, the account and signing out.
 */
export default function MenuLoading() {
  return (
    <div aria-busy="true" className="mx-auto w-full max-w-xl space-y-xxl">
      <PageHeaderSkeleton description={false} />
      <GroupedListSectionSkeleton title={false} rows={2} twoLines />
      <GroupedListSectionSkeleton rows={4} />
      <GroupedListSectionSkeleton title={false} rows={5} />
      <GroupedListSectionSkeleton rows={4} />
      <GroupedListSectionSkeleton rows={2} />
      <GroupedListSectionSkeleton rows={5} />
      <GroupedListSectionSkeleton title={false} rows={1} />
    </div>
  );
}
