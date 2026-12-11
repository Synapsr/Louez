"use client";

import { useRouter, useSearchParams } from "next/navigation";

import { Pagination } from "@/components/ui/pagination";

export const CUSTOMER_PAGE_SIZES = [25, 50, 100] as const;
export type CustomerPageSize = (typeof CUSTOMER_PAGE_SIZES)[number];

interface CustomersPaginationProps {
  totalCount: number;
  page: number;
  pageSize: number;
}

/** The customer list's footer: page and size live in the URL, 25 and page 1 stay out of it. */
export const CustomersPagination = ({ totalCount, page, pageSize }: CustomersPaginationProps) => {
  const router = useRouter();
  const searchParams = useSearchParams();

  const update = (changes: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    router.push(`/dashboard/customers?${params.toString()}`);
  };

  return (
    <Pagination
      page={page}
      pageSize={pageSize}
      totalCount={totalCount}
      pageSizes={CUSTOMER_PAGE_SIZES}
      onPageChange={(nextPage) => update({ page: nextPage > 1 ? String(nextPage) : null })}
      onPageSizeChange={(nextSize) =>
        update({ pageSize: nextSize === 25 ? null : String(nextSize), page: null })
      }
    />
  );
};
