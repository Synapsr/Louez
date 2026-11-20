import { Skeleton } from '@louez/ui'

import { CustomersListSkeleton } from './customers-list-skeleton'

export default function CustomersLoading() {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-1">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>

      {/* Count, search and filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="order-2 h-4 w-24 sm:order-1" />
        <div className="order-1 flex gap-2 sm:order-2">
          <Skeleton className="h-11 flex-1 sm:h-9 sm:w-[250px] sm:flex-none" />
          <Skeleton className="h-11 w-24 sm:h-9" />
          <Skeleton className="hidden h-9 w-[150px] sm:block" />
          <Skeleton className="hidden h-9 w-[180px] sm:block" />
          <Skeleton className="hidden h-9 w-24 sm:block" />
        </div>
      </div>

      <CustomersListSkeleton />
    </div>
  )
}
