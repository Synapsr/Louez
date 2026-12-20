/**
 * What `pnpm config:check` holds every build profile of eas.json to, once its
 * config is resolved the way EAS resolves it. Pure: the config comes in, the
 * problems go out.
 */
import type { ExpoConfig } from "expo/config";

import {
  DEVELOPMENT_URL,
  LINK_HOST,
  PREVIEW_URL,
  PRODUCTION_URL,
  appLinkData,
} from "../app.config.ts";

/** The kinds of build, by the eas.json profile a profile extends (or is). */
export type BuildKind = "production" | "preview" | "development";

/** The dashboard each kind of build shows. */
export const BACKEND_BY_KIND: Readonly<Record<BuildKind, string>> = {
  production: PRODUCTION_URL,
  preview: PREVIEW_URL,
  development: DEVELOPMENT_URL,
};

export const isBuildKind = (value: string): value is BuildKind => value in BACKEND_BY_KIND;

export interface ConfigProblems {
  errors: string[];
  warnings: string[];
}

const read = (value: unknown, key: string): unknown =>
  value && typeof value === "object"
    ? Object.entries(value).find(([k]) => k === key)?.[1]
    : undefined;

/** Whether one autoVerify VIEW filter of the config holds every link of the app. */
function declaresAppLinks(config: ExpoConfig): boolean {
  const expected = appLinkData(LINK_HOST);
  return (config.android?.intentFilters ?? []).some(
    (filter) =>
      filter.action === "VIEW" &&
      filter.autoVerify === true &&
      ["BROWSABLE", "DEFAULT"].every((category) => filter.category?.includes(category)) &&
      expected.every((entry) =>
        (Array.isArray(filter.data) ? filter.data : [filter.data]).some(
          (data) =>
            data?.scheme === entry.scheme &&
            data.host === entry.host &&
            data.path === entry.path &&
            data.pathPrefix === entry.pathPrefix,
        ),
      ),
  );
}

/**
 * The problems of one profile's config: errors fail the check, warnings are
 * printed. `easBuild`: running on an EAS build machine (`EAS_BUILD`), where
 * a missing project id is an error (push tokens need it).
 */
export function checkProfileConfig(options: {
  kind: BuildKind;
  config: ExpoConfig;
  easBuild: boolean;
}): ConfigProblems {
  const { kind, config, easBuild } = options;
  const errors: string[] = [];
  const warnings: string[] = [];
  const extra = config.extra ?? {};

  const backend = read(extra, "backendOrigin");
  if (backend !== BACKEND_BY_KIND[kind]) {
    errors.push(`shows ${String(backend)}, a ${kind} build shows ${BACKEND_BY_KIND[kind]}`);
  }
  if (kind === "production" && read(extra, "webViewDebugging") === true) {
    errors.push("lets the WebViews be inspected in a production build");
  }
  const aps = read(config.ios?.entitlements, "aps-environment");
  if (kind !== "development" && aps !== "production") {
    errors.push(`uses the ${String(aps)} APNs environment in a ${kind} build`);
  }

  const domains = config.ios?.associatedDomains ?? [];
  const hosts = new Set([LINK_HOST]);
  if (typeof backend === "string" && backend.startsWith("https://")) {
    hosts.add(new URL(backend).hostname);
  }
  for (const host of hosts) {
    for (const domain of [`applinks:${host}`, `webcredentials:${host}`]) {
      if (!domains.includes(domain)) errors.push(`has no associated domain ${domain}`);
    }
  }
  if (!declaresAppLinks(config)) {
    errors.push(`has no verified Android intent filter for the app's links on ${LINK_HOST}`);
  }

  const projectId = read(read(extra, "eas"), "projectId");
  if (typeof projectId !== "string" || !projectId) {
    (easBuild ? errors : warnings).push("has no EAS_PROJECT_ID: no push token");
  }
  return { errors, warnings };
}
