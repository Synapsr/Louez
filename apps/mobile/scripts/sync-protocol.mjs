// The web↔app contract lives in the dashboard (apps/web/lib/native/protocol.ts)
// and is copied here verbatim, so both sides compile against the same shapes.
//   pnpm protocol:sync    copy it after the web file changed
//   pnpm protocol:check   fail when the copy drifted (also run by `pnpm test`)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const mobileRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(mobileRoot, "../web/lib/native/protocol.ts");
const target = join(mobileRoot, "src/bridge/protocol.ts");

const expected = readFileSync(source, "utf8");
let current = null;
try {
  current = readFileSync(target, "utf8");
} catch {
  current = null;
}

if (process.argv.includes("--check")) {
  if (current !== expected) {
    console.error(
      "src/bridge/protocol.ts differs from apps/web/lib/native/protocol.ts: run `pnpm protocol:sync`.",
    );
    process.exit(1);
  }
  console.log("protocol: in sync");
} else if (current !== expected) {
  writeFileSync(target, expected);
  console.log("protocol: copied from apps/web/lib/native/protocol.ts");
} else {
  console.log("protocol: already in sync");
}
