import type { ReactNode } from "react";

import Link from "next/link";

import {
  PageHeader,
  PageHeaderActions,
  PageHeaderBack,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { ArrowLeftIcon } from "@louez/ui/icons";

import { cn } from "@louez/utils";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { nativeBackLinkProps } from "@/components/native/util.native-back";

type SettingsPageShellProps = {
  actions?: ReactNode;
  back?: { href: string; label: string };
  /** Beside the title: a stage, a state. */
  badge?: ReactNode;
  children: ReactNode;
  description?: string;
  /** The mark of the service the page sets up, a full square. */
  logo?: string;
  title: string;
  /** `h1` for a page shown outside the settings, which has no "Paramètres" h1 above it. */
  titleLevel?: "h1" | "h2";
  width?: "default" | "wide";
};

export const SettingsPageShell = ({
  actions,
  back,
  badge,
  children,
  description,
  logo,
  title,
  titleLevel = "h2",
  width = "default",
}: SettingsPageShellProps) => {
  const Title = titleLevel;
  return (
    <>
      <DashboardBreadcrumbLabel label={title} />
      {/* While a feature intro is shown (a selling step), its headline
          replaces the page heading: the description goes, and the title is
          kept for screen readers only from `sm`, where the breadcrumb names
          the page in full. On a phone the breadcrumb is truncated, so the
          title stays. Actions (if any) keep their place. */}
      <div
        className={cn(
          "mx-auto w-full min-w-0 space-y-xl sm:space-y-xxl",
          "[&:has([data-feature-intro])_[data-page-description]]:hidden sm:[&:has([data-feature-intro])_[data-page-title]]:sr-only sm:[&:has([data-feature-intro])_[data-page-actions]]:ms-auto",
          width === "wide" ? "max-w-5xl" : "max-w-4xl",
        )}
      >
        {back && (
          <PageHeaderBack render={<Link href={back.href} {...nativeBackLinkProps} />}>
            <ArrowLeftIcon className="h-4 w-4" />
            {back.label}
          </PageHeaderBack>
        )}

        {/* The settings already open on their h1 ("Paramètres"): a page here
            takes the section title step. The description keeps its larger
            size from `sm` and the actions stay on one line, as before. */}
        <PageHeader>
          {logo && (
            <span className="bg-background size-12 shrink-0 overflow-hidden corner-l edge-s sm:size-14">
              <img src={logo} alt="" className="size-full object-cover" />
            </span>
          )}
          <PageHeaderContent data-page-title="">
            {/* From 1024 px it sits level with "Paramètres" at the head of the
                menu column, so it takes the same size. */}
            <PageHeaderTitle
              size="section"
              className={cn(
                titleLevel === "h2" && "lg:text-body-xxl",
                badge && "flex flex-wrap items-center gap-x-m gap-y-xs",
              )}
              render={<Title />}
            >
              {title}
              {badge}
            </PageHeaderTitle>
            {description && (
              <PageHeaderDescription data-page-description="" className="sm:text-body-l">
                {description}
              </PageHeaderDescription>
            )}
          </PageHeaderContent>
          {actions && (
            <PageHeaderActions data-page-actions="" className="flex-nowrap">
              {actions}
            </PageHeaderActions>
          )}
        </PageHeader>

        {children}
      </div>
    </>
  );
};
