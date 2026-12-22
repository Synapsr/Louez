import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { capabilities, outOfScopeServerModules } from "./inventory";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const webRoot = join(repoRoot, "apps/web");
const SKIPPED_DIRS = new Set(["node_modules", ".next", ".turbo", "dist", "coverage"]);

const listSourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return SKIPPED_DIRS.has(entry.name) ? [] : listSourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });

/** Leading comments and blank lines removed, so the first statement comes first. */
const stripLeadingTrivia = (source: string): string => {
  let rest = source.replace(/^\uFEFF/, "");
  for (;;) {
    const trimmed = rest.trimStart();
    if (trimmed.startsWith("//")) {
      const end = trimmed.indexOf("\n");
      rest = end === -1 ? "" : trimmed.slice(end + 1);
    } else if (trimmed.startsWith("/*")) {
      const end = trimmed.indexOf("*/");
      rest = end === -1 ? "" : trimmed.slice(end + 2);
    } else {
      return trimmed;
    }
  }
};

const isServerModule = (source: string): boolean =>
  /^(['"])use server\1/.test(stripLeadingTrivia(source));

const serverModules = listSourceFiles(webRoot)
  .map((file) => ({ file, source: readFileSync(file, "utf8") }))
  .filter(({ source }) => isServerModule(source))
  .map(({ file }) => relative(repoRoot, file).split("\\").join("/"));

const allSources = capabilities.flatMap((capability) =>
  capability.sources.map((source) => ({ id: capability.id, ...source })),
);

const STOREFRONT_ROOT = "apps/web/app/(storefront)/";

test("finds the storefront's server modules", () => {
  // Guards the scanner itself: a broken directive check would pass everything.
  assert.ok(serverModules.length >= 10, `only ${serverModules.length} "use server" modules found`);
});

test("only the storefront has server actions: a dashboard action is a procedure", () => {
  // A server action's id changes when its file moves or its arguments change,
  // and a tab opened before the deploy then loses what the user typed.
  assert.deepEqual(
    serverModules.filter((path) => !path.startsWith(STOREFRONT_ROOT)),
    [],
    "Write a procedure instead (docs/architecture/api-and-agents.md)",
  );
});

test("the storefront's server modules are the ones listed", () => {
  assert.deepEqual(
    [...serverModules].sort(),
    outOfScopeServerModules.map((module) => module.path).sort(),
  );
});

test("capability ids are unique", () => {
  const seen = new Set<string>();
  const duplicates = capabilities
    .map((capability) => capability.id)
    .filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
  assert.deepEqual(duplicates, []);
});

test("every source file exists and names something in it", () => {
  const missingFiles: string[] = [];
  const missingNames: string[] = [];

  for (const source of allSources) {
    const file = join(repoRoot, source.path);
    if (!existsSync(file)) {
      missingFiles.push(`${source.id}: ${source.path}`);
      continue;
    }
    const text = readFileSync(file, "utf8");
    const needle =
      source.kind === "route"
        ? new RegExp(`export\\s+(?:async\\s+function|const)\\s+${source.name.split(" ")[0]}\\b`)
        : source.kind === "orpc"
          ? new RegExp(`\\b${source.name.split(".").pop()}\\b`)
          : source.kind === "mcp-tool"
            ? new RegExp(`['"]${source.name}['"]`)
            : null;
    if (needle && !needle.test(text))
      missingNames.push(`${source.id}: ${source.path} ${source.name}`);
  }

  assert.deepEqual(missingFiles, [], "Source files that do not exist");
  assert.deepEqual(missingNames, [], "Sources whose name is not in the file");
});

test("a migrated capability has no hand-written MCP tool left", () => {
  const legacy = capabilities
    .filter((capability) => "migrated" in capability && capability.migrated)
    .flatMap((capability) =>
      capability.sources
        .filter((source) => source.kind === "mcp-tool")
        .map((source) => `${capability.id}: ${source.kind} ${source.name}`),
    );
  assert.deepEqual(legacy, []);
});
