"use client";

import { useCallback, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CodeIcon, TerminalIcon, WarningIcon } from "@louez/ui/icons";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, Skeleton } from "@louez/ui";

import type { IntegrationCatalogItem } from "@/lib/integrations/registry/types";
import {
  CATALOG_GRID_CLASS,
  CatalogRequestTile,
  CatalogTile,
  type CatalogTileStatus,
} from "@/components/dashboard/catalog-tile";
import { SearchInput } from "@/components/ui/search-input";
import { orpc } from "@/lib/orpc/react";

import { RequestIntegrationDialog } from "./request-integration-dialog";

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

type Category = "louez" | "calendar" | "insurance";

type Entry = {
  id: string;
  category: Category;
  name: string;
  description: string;
  row: React.ReactNode;
};

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function IntegrationsCatalogView({ canRequest }: { canRequest: boolean }) {
  const t = useTranslations();
  const tRequest = useTranslations("dashboard.settings.integrationsHub.request");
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

  const [search, setSearch] = useState("");
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestTool, setRequestTool] = useState("");
  const openRequest = (tool = "") => {
    setRequestTool(tool);
    setRequestOpen(true);
  };

  const hub = "dashboard.settings.integrationsHub";
  const entries: Entry[] = [
    ...LOUEZ_ITEMS.map((item): Entry => {
      const name = resolveMessage(item.nameKey, item.id);
      const description = resolveMessage(item.descriptionKey, "");
      return {
        id: item.id,
        category: "louez",
        name,
        description,
        row: (
          <CatalogTile
            key={item.id}
            href={item.href}
            icon={item.icon}
            name={name}
            description={description}
            onPrefetch={() => prefetchRoute(item.href)}
            badge={
              item.badge
                ? { label: resolveMessage(item.badge.labelKey, ""), variant: item.badge.variant }
                : undefined
            }
          />
        ),
      };
    }),
    ...integrations
      .filter(
        (item): item is IntegrationCatalogItem & { category: "calendar" | "insurance" } =>
          item.category === "calendar" || item.category === "insurance",
      )
      .map((item): Entry => {
        const name = resolveMessage(item.nameKey, item.id);
        const description = resolveMessage(item.descriptionKey, "");
        // A calendar is connected; an insurer is switched on.
        const status: CatalogTileStatus | undefined =
          item.category === "calendar"
            ? item.connected
              ? { label: resolveMessage(`${hub}.statusLabels.connected`, "Connected") }
              : undefined
            : item.enabled
              ? { label: resolveMessage(`${hub}.statusLabels.enabled`, "Enabled") }
              : undefined;
        return {
          id: item.id,
          category: item.category,
          name,
          description,
          row: (
            <CatalogTile
              key={item.id}
              href={`/dashboard/settings/integrations/${item.id}`}
              logo={item.logoPath}
              name={name}
              description={description}
              status={status}
              onPrefetch={() => prefetchIntegration(item.id)}
            />
          ),
        };
      }),
  ];

  const query = normalize(search.trim());
  const shown = entries.filter(
    (entry) => !query || normalize(`${entry.name} ${entry.description}`).includes(query),
  );
  const typed = search.trim();

  const groups: { category: Category; label: string }[] = [
    { category: "louez", label: "Louez" },
    { category: "calendar", label: resolveMessage(`${hub}.categories.calendar.name`, "Calendar") },
    {
      category: "insurance",
      label: resolveMessage(`${hub}.categories.insurance.name`, "Insurance"),
    },
  ];
  const visibleGroups = groups.filter(
    (group) =>
      shown.some((entry) => entry.category === group.category) ||
      (catalogQuery.isLoading && !query && group.category !== "louez"),
  );
  const lastGroup = visibleGroups.at(-1)?.category;

  // What is not here can be asked for: the search's words go along.
  const requestTile = (
    <CatalogRequestTile
      key="request"
      name={
        shown.length === 0 && typed ? tRequest("buttonFor", { tool: typed }) : tRequest("button")
      }
      description={tRequest("description")}
      onClick={() => openRequest(shown.length === 0 ? typed : "")}
    />
  );

  return (
    <div className="@container/catalog min-w-0 space-y-xl">
      <SearchInput
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        onClear={() => setSearch("")}
        clearLabel={t("dashboard.products.clearSearch")}
        placeholder={resolveMessage(`${hub}.searchPlaceholder`, "Search")}
        aria-label={resolveMessage(`${hub}.searchPlaceholder`, "Search")}
      />

      {catalogLoadError && (
        <Alert variant="error">
          <WarningIcon className="size-4" />
          <AlertDescription>
            {resolveMessage(`${hub}.loadError`, "Unable to load integrations.")}
          </AlertDescription>
        </Alert>
      )}

      {visibleGroups.map((group) => (
        <section key={group.category} className="space-y-m">
          <h3 className="text-muted-foreground text-body-s font-medium">{group.label}</h3>
          <div className={CATALOG_GRID_CLASS}>
            {shown.filter((entry) => entry.category === group.category).map((entry) => entry.row)}
            {catalogQuery.isLoading &&
              group.category !== "louez" &&
              [0, 1].map((index) => (
                <Skeleton key={`skeleton-${index}`} className="h-32 corner-l" />
              ))}
            {canRequest && group.category === lastGroup && requestTile}
          </div>
        </section>
      ))}

      {visibleGroups.length === 0 && (
        <div className="space-y-m">
          <p className="text-muted-foreground text-body-m">
            {typed ? tRequest("noMatch", { search: typed }) : null}
          </p>
          {canRequest && <div className={CATALOG_GRID_CLASS}>{requestTile}</div>}
        </div>
      )}

      <RequestIntegrationDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        initialTool={requestTool}
      />
    </div>
  );
}
