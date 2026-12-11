"use client";

import { useCallback, useRef } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightIcon, CodeIcon, TerminalIcon, WarningIcon } from "@louez/ui/icons";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, Badge, Card, Skeleton } from "@louez/ui";

import type { IntegrationCatalogItem } from "@/lib/integrations/registry/types";
import { orpc } from "@/lib/orpc/react";

type BuiltInItem = {
  id: string;
  href: string;
  icon: React.ElementType;
  nameKey: string;
  descriptionKey: string;
  badge?: {
    labelKey: string;
    variant: "progress" | "expired";
  };
};

const LOUEZ_ITEMS: BuiltInItem[] = [
  {
    id: "widget",
    href: "/dashboard/settings/integrations/widget",
    icon: CodeIcon,
    nameKey: "dashboard.settings.integrationsHub.builtIn.widget.name",
    descriptionKey: "dashboard.settings.integrationsHub.builtIn.widget.description",
    badge: {
      labelKey: "dashboard.settings.integrationsHub.recommended",
      variant: "progress",
    },
  },
  {
    id: "mcp",
    href: "/dashboard/settings/integrations/mcp",
    icon: TerminalIcon,
    nameKey: "dashboard.settings.integrationsHub.builtIn.mcp.name",
    descriptionKey: "dashboard.settings.integrationsHub.builtIn.mcp.description",
  },
  {
    id: "api",
    href: "/dashboard/settings/integrations/api",
    icon: CodeIcon,
    nameKey: "dashboard.settings.integrationsHub.builtIn.api.name",
    descriptionKey: "dashboard.settings.integrationsHub.builtIn.api.description",
    badge: {
      labelKey: "dashboard.settings.integrationsHub.lifecycle.beta",
      variant: "expired",
    },
  },
];

const TULIP_INTEGRATION_ID = "tulip";

function IntegrationItemCard({
  href,
  icon: Icon,
  logo,
  name,
  description,
  badge,
  onPrefetch,
}: {
  href: string;
  icon?: React.ElementType;
  logo?: string;
  name: string;
  description: string;
  badge?: {
    label: string;
    variant: "progress" | "expired" | "success";
  };
  onPrefetch?: () => void;
}) {
  return (
    <Link
      href={href}
      onFocus={onPrefetch}
      onMouseEnter={onPrefetch}
      onTouchStart={onPrefetch}
      className="group focus-visible:ring-ring focus-visible:ring-offset-background block corner-xl outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
    >
      <Card className="group-hover:border-primary/40 group-hover:bg-well-hover h-full px-xl py-xl transition sm:px-xxl">
        <div className="flex items-start gap-xl">
          {Icon ? (
            <div className="bg-muted text-foreground flex h-11 w-11 shrink-0 items-center justify-center corner-l">
              <Icon className="h-5 w-5" />
            </div>
          ) : logo ? (
            <div className="bg-background h-11 w-11 shrink-0 overflow-hidden corner-l edge-s p-s">
              <img src={logo} alt="" className="h-full w-full object-contain" />
            </div>
          ) : null}
          <div className="min-w-0 flex-1 py-xxs">
            <div className="flex flex-wrap items-center gap-x-m gap-y-xs">
              <span className="font-medium">{name}</span>
              {badge && (
                <Badge variant={badge.variant}>
                  {badge.label}
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground mt-xs text-body-m">{description}</p>
          </div>
          <ArrowRightIcon
            aria-hidden="true"
            className="text-muted-foreground mt-xs h-4 w-4 shrink-0 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100"
          />
        </div>
      </Card>
    </Link>
  );
}

export function IntegrationsCatalogView() {
  const t = useTranslations();
  const router = useRouter();
  const queryClient = useQueryClient();
  const prefetchedIntegrationsRef = useRef<Set<string>>(new Set());

  const resolveMessage = (key: string, fallback: string): string => {
    try {
      const value = t(key as never);
      if (!value || value === key) return fallback;
      return value;
    } catch {
      return fallback;
    }
  };

  const catalogQuery = useQuery({
    ...orpc.dashboard.integrations.listCatalog.queryOptions({ input: {} }),
  });

  const prefetchRoute = useCallback(
    (href: string) => {
      router.prefetch(href);
    },
    [router],
  );

  const prefetchIntegration = useCallback(
    (integrationId: string) => {
      const href = `/dashboard/settings/integrations/${integrationId}`;
      prefetchRoute(href);

      if (prefetchedIntegrationsRef.current.has(integrationId)) {
        return;
      }

      prefetchedIntegrationsRef.current.add(integrationId);

      void queryClient.prefetchQuery(
        orpc.dashboard.integrations.getDetail.queryOptions({
          input: { integrationId },
        }),
      );

      if (integrationId === TULIP_INTEGRATION_ID) {
        void queryClient.prefetchQuery(
          orpc.dashboard.integrations.getTulipState.queryOptions({
            input: {},
          }),
        );
      }
    },
    [prefetchRoute, queryClient],
  );

  const catalogLoadError =
    catalogQuery.isError || (catalogQuery.data ? "error" in catalogQuery.data : false);

  const integrations: IntegrationCatalogItem[] =
    catalogQuery.data && !("error" in catalogQuery.data)
      ? (catalogQuery.data.integrations as unknown as IntegrationCatalogItem[])
      : [];

  const insuranceIntegrations = integrations.filter((i) => i.category === "insurance");
  const calendarIntegrations = integrations.filter((i) => i.category === "calendar");

  return (
    <div className="@container/catalog space-y-xxl sm:space-y-[calc(var(--space-xxl)*4/3)]">
      {/* Built-in by Louez.io */}
      <section className="space-y-l">
        <h3 className="text-muted-foreground text-body-s font-medium tracking-wider uppercase">
          {resolveMessage("dashboard.settings.integrationsHub.sections.byLouez", "By Louez.io")}
        </h3>
        <div className="grid gap-l @2xl/catalog:grid-cols-2">
          {LOUEZ_ITEMS.map((item) => (
            <IntegrationItemCard
              key={item.id}
              href={item.href}
              icon={item.icon}
              name={resolveMessage(item.nameKey, item.id)}
              description={resolveMessage(item.descriptionKey, "")}
              onPrefetch={() => prefetchRoute(item.href)}
              badge={
                item.badge
                  ? {
                      label: resolveMessage(item.badge.labelKey, ""),
                      variant: item.badge.variant,
                    }
                  : undefined
              }
            />
          ))}
        </div>
      </section>

      {catalogLoadError && (
        <Alert variant="error">
          <WarningIcon className="h-4 w-4" />
          <AlertDescription>
            {resolveMessage(
              "dashboard.settings.integrationsHub.loadError",
              "Unable to load integrations.",
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Calendar */}
      {!catalogLoadError && (
        <section className="space-y-l">
          <h3 className="text-muted-foreground text-body-s font-medium tracking-wider uppercase">
            {resolveMessage("dashboard.settings.integrationsHub.sections.calendar", "Calendar")}
          </h3>
          {catalogQuery.isLoading ? (
            <div className="grid gap-l @2xl/catalog:grid-cols-2">
              <Skeleton className="h-[84px] corner-m" />
              <Skeleton className="h-[84px] corner-m" />
            </div>
          ) : (
            <div className="grid gap-l @2xl/catalog:grid-cols-2">
              {calendarIntegrations.map((item) => (
                <IntegrationItemCard
                  key={item.id}
                  href={`/dashboard/settings/integrations/${item.id}`}
                  logo={item.logoPath}
                  name={resolveMessage(item.nameKey, item.id)}
                  description={resolveMessage(item.descriptionKey, "")}
                  onPrefetch={() => prefetchIntegration(item.id)}
                  badge={
                    item.connected
                      ? {
                          label: resolveMessage(
                            "dashboard.settings.integrationsHub.statusLabels.connected",
                            "Connected",
                          ),
                          variant: "success",
                        }
                      : undefined
                  }
                />
              ))}
              {!catalogQuery.isLoading && calendarIntegrations.length === 0 && (
                <p className="text-muted-foreground text-body-m">
                  {resolveMessage(
                    "dashboard.settings.integrationsHub.noIntegrations",
                    "No integrations available yet.",
                  )}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Insurance */}
      {!catalogLoadError && (
        <section className="space-y-l">
          <h3 className="text-muted-foreground text-body-s font-medium tracking-wider uppercase">
            {resolveMessage("dashboard.settings.integrationsHub.sections.insurance", "Insurance")}
          </h3>
          {catalogQuery.isLoading ? (
            <div className="grid gap-l @2xl/catalog:grid-cols-2">
              <Skeleton className="h-[84px] corner-m" />
            </div>
          ) : (
            <div className="grid gap-l @2xl/catalog:grid-cols-2">
              {insuranceIntegrations.map((item) => (
                <IntegrationItemCard
                  key={item.id}
                  href={`/dashboard/settings/integrations/${item.id}`}
                  logo={item.logoPath}
                  name={resolveMessage(item.nameKey, item.id)}
                  description={resolveMessage(item.descriptionKey, "")}
                  onPrefetch={() => prefetchIntegration(item.id)}
                  badge={
                    item.enabled
                      ? {
                          label: resolveMessage(
                            "dashboard.settings.integrationsHub.statusLabels.enabled",
                            "Enabled",
                          ),
                          variant: "success",
                        }
                      : undefined
                  }
                />
              ))}
              {!catalogQuery.isLoading && insuranceIntegrations.length === 0 && (
                <p className="text-muted-foreground text-body-m">
                  {resolveMessage(
                    "dashboard.settings.integrationsHub.noIntegrations",
                    "No integrations available yet.",
                  )}
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
