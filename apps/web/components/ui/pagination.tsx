"use client";

import type { MouseEvent } from "react";

import Link from "next/link";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { cn } from "@louez/utils";

/**
 * Where each page lives, as plain data so a server component can pass it:
 * the pathname, the query it keeps, and the page's own parameter. Page 1
 * drops the parameter, so the first page keeps the list's bare URL.
 */
export type PaginationHref = {
  pathname: string;
  searchParams?: Record<string, string>;
  /** Defaults to `page`. */
  param?: string;
};

type PaginationCount =
  | {
      /** Known total: the footer also says which rows are on screen. */
      totalCount: number;
      pageSize: number;
      totalPages?: never;
    }
  | {
      /** Only the number of pages is known: no "showing" line. */
      totalPages: number;
      totalCount?: never;
      pageSize?: number;
    };

type PaginationNavigation =
  | {
      onPageChange: (page: number) => void;
      pageHref?: never;
      onLinkClick?: never;
    }
  | {
      /** Previous and next become real links (new tab, copy link). */
      pageHref: PaginationHref;
      /** A client list can run the click itself (a transition); modified clicks stay native. */
      onLinkClick?: (event: MouseEvent<HTMLAnchorElement>, href: string) => void;
      onPageChange?: never;
    };

type PaginationProps = PaginationCount &
  PaginationNavigation & {
    page: number;
    /** With its sizes, shows the "per page" selector. */
    onPageSizeChange?: (pageSize: number) => void;
    pageSizes?: readonly number[];
    className?: string;
  };

const hrefForPage = (
  { pathname, searchParams = {}, param = "page" }: PaginationHref,
  page: number,
) => {
  const params = new URLSearchParams(searchParams);
  if (page > 1) params.set(param, String(page));
  else params.delete(param);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
};

/**
 * Pagination footer of the dashboard lists. It owns no state: the list says
 * where the page lives, either through `onPageChange` (nuqs, router, …) or
 * through `pageHref`, which turns previous and next into links.
 */
export const Pagination = (props: PaginationProps) => {
  const { page, onPageSizeChange, pageSizes = [], className } = props;
  const t = useTranslations("common.pagination");

  if (props.totalCount === 0) return null;

  const totalPages =
    props.totalCount !== undefined
      ? Math.max(1, Math.ceil(props.totalCount / props.pageSize))
      : Math.max(1, props.totalPages);
  const pageSize = props.pageSize;

  const step = (target: number, disabled: boolean) => {
    if (props.pageHref) {
      if (disabled) return {};
      const href = hrefForPage(props.pageHref, target);
      const { onLinkClick } = props;
      return {
        render: (
          <Link
            href={href}
            onClick={onLinkClick ? (event) => onLinkClick(event, href) : undefined}
          />
        ),
      };
    }
    const { onPageChange } = props;
    return { onClick: () => onPageChange(target) };
  };

  const showsRange = props.totalCount !== undefined && pageSize !== undefined;

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-between gap-xl px-m sm:flex-row",
        // Without the range, the controls keep the end of the row.
        !showsRange && "sm:justify-end",
        className,
      )}
      data-slot="pagination"
    >
      {showsRange && (
        <div className="text-muted-foreground text-body-m tabular-nums">
          {t("showing", {
            start: (page - 1) * pageSize + 1,
            end: Math.min(page * pageSize, props.totalCount),
            total: props.totalCount,
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-xl">
        {onPageSizeChange && pageSizes.length > 0 && pageSize !== undefined && (
          <div className="flex items-center gap-m">
            <span className="text-muted-foreground text-body-m whitespace-nowrap">
              {t("perPage")}
            </span>
            <Select
              items={pageSizes.map((size) => ({ value: String(size), label: String(size) }))}
              value={String(pageSize)}
              onValueChange={(value) => {
                if (value !== null) onPageSizeChange(Number(value));
              }}
            >
              <SelectTrigger size="sm" touch className="w-18" aria-label={t("perPage")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizes.map((size) => (
                  <SelectItem key={size} value={String(size)} label={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="flex items-center gap-xs">
          <Button
            variant="outline"
            size="icon-sm"
            touch
            disabled={page <= 1}
            aria-label={t("previous")}
            {...step(page - 1, page <= 1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-20 px-m text-center text-body-m whitespace-nowrap tabular-nums">
            {t("page", { current: page, total: totalPages })}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            touch
            disabled={page >= totalPages}
            aria-label={t("next")}
            {...step(page + 1, page >= totalPages)}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};
