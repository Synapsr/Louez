'use client';

import { Fragment } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useDashboardBreadcrumbs } from './dashboard-breadcrumbs-context';
import { getDashboardBreadcrumbItems } from './util.dashboard-breadcrumbs';

/** `inert` shows the trail without its links, where there is nowhere to go: a demo scene. */
export const DashboardBreadcrumbs = ({ inert = false }: { inert?: boolean }) => {
  const currentPathname = usePathname();
  const t = useTranslations('dashboard.breadcrumbs');
  const { labels, pathname: providedPathname } = useDashboardBreadcrumbs();
  const pathname = providedPathname ?? currentPathname;
  const breadcrumbItems = getDashboardBreadcrumbItems(pathname, labels);
  const homeLabel = t('home');

  // Short of room, the sections in between give way first, down to a letter
  // and its ellipsis; « Accueil » and the current page keep their width (a
  // flex shrink shared by weight still shaved a fraction of a pixel off them,
  // enough for an ellipsis). The current page is capped instead, to what is
  // left once « Accueil » (estimated at 1ch a letter, 2ch for a CJK one: a
  // little generous), the chevrons with their gaps and the folded sections
  // have their room: it truncates cleanly rather than pushing the trail out
  // of the header.
  const crumbCount = breadcrumbItems.length;
  const homeWidth = Array.from(homeLabel).reduce(
    (width, char) => width + (char.charCodeAt(0) >= 0x2e80 ? 2 : 1),
    0,
  );
  const currentPageMaxWidth = `calc(100% - ${homeWidth}ch - ${crumbCount} * (0.875rem + 2 * var(--crumb-gap)) - ${Math.max(crumbCount - 1, 0)} * 1.375rem)`;

  return (
    <nav
      aria-label={t('label')}
      className="ml-xs min-w-0 flex-1 overflow-hidden"
    >
      {/* The gaps tighten on phones, where the monogram and three buttons share the header. */}
      <ol className="text-muted-foreground flex min-w-0 items-center gap-(--crumb-gap) overflow-hidden text-body-m [--crumb-gap:--spacing(1)] sm:[--crumb-gap:--spacing(1.5)]">
        <li className="max-w-full shrink-0">
          {pathname !== '/dashboard' && !inert ? (
            <Link
              href="/dashboard"
              className="hover:text-foreground block truncate transition-colors"
            >
              {homeLabel}
            </Link>
          ) : (
            <span
              className={
                pathname === '/dashboard'
                  ? 'text-foreground block truncate font-medium'
                  : 'block truncate'
              }
            >
              {homeLabel}
            </span>
          )}
        </li>
        {breadcrumbItems.map((item, index) => {
          const isLast = index === crumbCount - 1;
          const isCurrentPage = item.href === pathname;
          const label =
            'translationKey' in item
              ? t(item.translationKey)
              : item.label;

          return (
            <Fragment key={item.href}>
              <li aria-hidden="true" className="shrink-0">
                <ChevronRight className="h-3.5 w-3.5" />
              </li>
              <li
                className={isLast ? 'min-w-0 shrink-0' : 'min-w-[1.375rem]'}
                style={isLast ? { maxWidth: currentPageMaxWidth } : undefined}
              >
                {isCurrentPage ? (
                  <span
                    aria-current="page"
                    className="text-foreground block truncate font-medium"
                  >
                    {label}
                  </span>
                ) : inert ? (
                  <span className="block truncate">{label}</span>
                ) : (
                  <Link
                    href={item.href}
                    className="hover:text-foreground block truncate transition-colors"
                  >
                    {label}
                  </Link>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
};
