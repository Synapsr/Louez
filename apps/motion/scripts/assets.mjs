// Builds generated/: everything the compositions load that lives elsewhere in the repo
// (fonts, Ciel stills, grain, orb, the Matière runtime, the Ciel palettes), GSAP from npm,
// and the Tailwind stylesheet compiled with the back office's own theme.
//   pnpm --filter @louez/motion assets
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const web = path.resolve(root, "../web");
const out = path.join(root, "generated");
const require = createRequire(import.meta.url);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const copy = (from, to) => {
  cpSync(from, path.join(out, to), { recursive: true });
};

// Fonts and textures, at the paths the app's stylesheet expects (rewritten below).
copy(path.join(web, "public/fonts/Inter-4.1/web"), "fonts/Inter-4.1/web");
copy(path.join(web, "public/images/textures/ciels"), "images/textures/ciels");
copy(path.join(web, "public/images/textures/grain.png"), "images/textures/grain.png");
copy(path.join(web, "public/images/textures/orb-minuit.webp"), "images/textures/orb-minuit.webp");
copy(path.join(web, "public/demo"), "demo");

// JetBrains Mono, the films' mono (terminal, code, identifiers).
const mono = path.dirname(require.resolve("@fontsource-variable/jetbrains-mono/package.json"));
copy(
  path.join(mono, "files/jetbrains-mono-latin-wght-normal.woff2"),
  "fonts/JetBrainsMono/jetbrains-mono-latin-wght-normal.woff2",
);

// The Matière runtime that draws the live Ciels, untouched, and the Ciel palettes.
copy(path.join(web, "lib/matiere-lite.min.js"), "vendor/matiere-lite.min.js");
await build({
  entryPoints: [path.join(web, "lib/matieres/ciels.ts")],
  bundle: true,
  format: "esm",
  outfile: path.join(out, "vendor/ciels.js"),
  logLevel: "warning",
});

// GSAP and the plugins the films use (all free since GSAP 3.13).
const gsapDist = path.join(path.dirname(require.resolve("gsap/package.json")), "dist");
for (const file of [
  "gsap.min.js",
  "CustomEase.min.js",
  "SplitText.min.js",
  "MotionPathPlugin.min.js",
  "DrawSVGPlugin.min.js",
  "Flip.min.js",
]) {
  copy(path.join(gsapDist, file), `vendor/gsap/${file}`);
}

// The demo photos as CSS classes (`photo-ski-pack-sensation`): HyperFrames serves the files a
// page or a stylesheet references, not the ones a script asks for later.
const photoRules = [];
for (const trade of readdirSync(path.join(out, "demo"))) {
  for (const file of readdirSync(path.join(out, "demo", trade)).filter((f) =>
    f.endsWith(".webp"),
  )) {
    photoRules.push(
      `.photo-${trade}-${file.replace(/\.webp$/, "")} { background-image: url("./demo/${trade}/${file}"); }`,
    );
  }
}
writeFileSync(path.join(out, "photos.css"), `${photoRules.join("\n")}\n`);

// The stylesheet and the films' own code (see bundle.mjs).
execFileSync(process.execPath, [path.join(here, "bundle.mjs")], { cwd: root, stdio: "inherit" });

console.log("generated/ is ready");
