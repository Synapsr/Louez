// Builds the films' code and stylesheet into generated/ (run `assets` once before):
//   generated/motion.js — src/ as one classic script (IIFE) exposing `LouezMotion`;
//   generated/app.css   — Tailwind with the back office's theme, plus the films' own CSS.
//   node scripts/bundle.mjs [--watch]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, context } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Font and image URLs of the app's stylesheet become relative to generated/app.css.
execFileSync(
  path.join(root, "node_modules/.bin/tailwindcss"),
  ["-i", "src/styles/app.css", "-o", "generated/app.css"],
  {
    cwd: root,
    stdio: ["ignore", "ignore", "inherit"],
  },
);
const cssFile = path.join(root, "generated/app.css");
writeFileSync(
  cssFile,
  readFileSync(cssFile, "utf8").replace(
    /url\("\/(fonts|images|demo)\//g,
    (_, dir) => `url("./${dir}/`,
  ),
);
const options = {
  entryPoints: [path.join(root, "src/index.js")],
  bundle: true,
  format: "iife",
  globalName: "LouezMotion",
  target: "chrome120",
  outfile: path.join(root, "generated/motion.js"),
  loader: { ".svg": "text" },
  logLevel: "warning",
};

if (process.argv.includes("--watch")) {
  const ctx = await context(options);
  await ctx.watch();
  console.log("watching src/ → generated/motion.js");
} else {
  await build(options);
  console.log("generated/motion.js is ready");
}
