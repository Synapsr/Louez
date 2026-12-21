import { Skeleton } from "@louez/ui";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/**
 * The assistant's chat as it opens (chat-page.tsx): the full-bleed frame, the
 * history rail on a wide screen, the orb in the middle of the column and the
 * composer at its foot.
 */
export default function AiAssistantLoading() {
  return (
    <div
      aria-busy="true"
      className="-mx-(--dashboard-gutter) -mt-(--dashboard-gutter) -mb-m flex h-[calc(100svh-var(--dashboard-header-h,3.5rem)-var(--dashboard-tabbar-h,0px))] overflow-hidden md:-mb-xxl md:h-[calc(100svh-var(--dashboard-header-h,3.5rem)-2*var(--space-l))]"
    >
      <div className="bg-muted hidden w-64 shrink-0 space-y-xs edge-r-s p-l lg:block xl:w-72">
        <Skeleton className="mb-l h-9 w-full" />
        {range(8).map((row) => (
          <div key={row} className="flex h-9 items-center px-m">
            <Skeleton className={["h-4 w-40", "h-4 w-32", "h-4 w-44"][row % 3]} />
          </div>
        ))}
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-xl px-xl">
          <Skeleton className="size-20 corner-full" />
          <Skeleton className="h-6 w-64 max-w-full" />
        </div>
        <div className="mx-auto w-full max-w-3xl shrink-0 px-xs pb-m sm:px-l">
          <Skeleton className="h-28 w-full corner-xl" />
          <div className="flex justify-center pt-s">
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
