// Writes status-palettes.css from status-palettes.ts (development only).
// Run from the repository root after editing a palette:
//   node apps/web/components/dev/status-palettes.generate.mjs
// Node runs the TypeScript module directly (type stripping, Node 22.18+).
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { buildStatusPaletteStylesheet } from "./status-palettes.ts";

const HEADER = `/* Status palettes to compare (development only): written by status-palettes.generate.mjs
   from status-palettes.ts, do not edit by hand. Loaded by status-palette-switcher.tsx, which
   app/layout.tsx mounts only when NODE_ENV is development; \`?statuts=<id>\` on any page sets
   data-statuts on <html>, \`?statuts=actuel\` clears it. Badges, planning bars, list edges,
   status dots, the revenue chart and status covers read these tokens. */

`;

const target = fileURLToPath(new URL("./status-palettes.css", import.meta.url));
writeFileSync(target, HEADER + buildStatusPaletteStylesheet());
// The repository's formatter wraps the long color-mix() lines; this one file only.
const oxfmt = fileURLToPath(new URL("../../../../node_modules/.bin/oxfmt", import.meta.url));
execFileSync(oxfmt, ["--write", target], { stdio: "ignore" });
console.log(`Wrote ${target}`);
