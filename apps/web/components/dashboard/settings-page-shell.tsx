import type { ReactNode } from "react";

import Link from "next/link";

import { ArrowLeftIcon } from "@louez/ui/icons";

import { cn } from "@louez/utils";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";

type SettingsPageShellProps = {
  actions?: ReactNode;
  back?: { href: string; label: string };
  children: ReactNode;
  description?: string;
  title: string;
  /** `h1` for a page shown outside the settings, which has no "Paramètres" h1 above it. */
  titleLevel?: "h1" | "h2";
  width?: "default" | "wide";
};

export const SettingsPageShell = ({
  actions,
  back,
  children,
  description,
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
          "mx-auto w-full min-w-0 space-y-4 sm:space-y-6",
          "[&:has([data-feature-intro])_[data-page-description]]:hidden sm:[&:has([data-feature-intro])_[data-page-title]]:sr-only sm:[&:has([data-feature-intro])_[data-page-actions]]:ms-auto",
          width === "wide" ? "max-w-5xl" : "max-w-4xl",
        )}
      >
        {back && (
          <Link
            href={back.href}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            {back.label}
          </Link>
        )}

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div data-page-title="" className="min-w-0 flex-1 space-y-1">
            <Title className="text-lg sm:text-xl font-semibold tracking-tight">{title}</Title>
            {description && (
              <p data-page-description="" className="text-sm sm:text-base text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          {actions && (
            <div data-page-actions="" className="flex shrink-0 items-center gap-2">
              {actions}
            </div>
          )}
        </div>

        {children}
      </div>
    </>
  );
};
