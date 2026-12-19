// Renders the films and the README loops listed in targets.mjs.
//   node scripts/render.mjs                 every target, every language
//   node scripts/render.mjs a30 --lang en   one target, one language
//   node scripts/render.mjs readme --publish  also copy the README assets to .github/assets/motion
//   --draft  quick check: 30 fps, draft quality (films only)
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { targets } from "../targets.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "renders");
const publishDir = path.resolve(root, "../../.github/assets/motion");

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const names = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1] === "--lang"));
const onlyLang = option("lang");
const selected = Object.entries(targets).filter(
  ([name]) => names.length === 0 || names.some((n) => name.startsWith(n)),
);
if (selected.length === 0) {
  console.error(
    `No target matches ${names.join(", ")}. Targets: ${Object.keys(targets).join(", ")}`,
  );
  process.exit(1);
}

const run = (cmd, cmdArgs) => {
  const result = spawnSync(cmd, cmdArgs, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" },
  });
  if (result.status !== 0) throw new Error(`${cmd} ${cmdArgs.join(" ")} failed`);
};
const hf = (...hfArgs) => run(process.execPath, [path.join(root, "scripts/hf.mjs"), ...hfArgs]);
const ffmpeg = (...ffArgs) =>
  run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...ffArgs]);
const size = (file) => `${(statSync(file).size / 1024 / 1024).toFixed(2)} MB`;

mkdirSync(out, { recursive: true });
const published = [];

for (const [name, target] of selected) {
  for (const lang of target.langs) {
    if (onlyLang && lang !== onlyLang) continue;
    for (const theme of target.themes ?? [null]) {
      const variables = JSON.stringify({ lang, ...(theme ? { theme } : {}) });
      const base = [name, lang, theme].filter(Boolean).join("-");

      if (target.kind === "film") {
        const file = path.join(out, `${base}.mp4`);
        const draft = flag("draft");
        hf(
          "render",
          "-c",
          target.html,
          "--browser-gpu",
          "--variables",
          variables,
          "-q",
          draft ? "draft" : "delivery",
          ...(draft ? ["--fps", "30"] : []),
          "-o",
          file,
        );
        console.log(`✓ ${path.relative(root, file)} (${size(file)})`);
      }

      if (target.kind === "loop") {
        // Lossless frames first (the loop's last frame is the frame before frame 0), then the formats.
        const frames = path.join(out, "frames", base);
        rmSync(frames, { recursive: true, force: true });
        hf(
          "render",
          "-c",
          target.html,
          "--browser-gpu",
          "--variables",
          variables,
          "--format",
          "png-sequence",
          "-o",
          frames,
        );
        const pattern = path.join(frames, findPattern(frames));
        const fps = String(target.fps ?? 30);
        const dir = path.join(out, "readme");
        mkdirSync(dir, { recursive: true });
        const avif = path.join(dir, `${base}.avif`);
        const webp = path.join(dir, `${base}.webp`);
        const gif = path.join(dir, `${base}.gif`);
        const mp4 = path.join(dir, `${base}.mp4`);
        const poster = path.join(dir, `${base}.png`);
        ffmpeg(
          "-framerate",
          fps,
          "-i",
          pattern,
          "-vf",
          "format=yuv420p",
          "-c:v",
          "libsvtav1",
          "-preset",
          "4",
          "-crf",
          "30",
          "-loop",
          "0",
          "-f",
          "avif",
          avif,
        );
        ffmpeg(
          "-framerate",
          fps,
          "-i",
          pattern,
          "-vf",
          `fps=${Math.min(25, Number(fps))},scale=${target.webpWidth ?? 1280}:-2:flags=lanczos,format=bgra`,
          "-c:v",
          "libwebp_anim",
          "-quality",
          "82",
          "-compression_level",
          "6",
          "-loop",
          "0",
          webp,
        );
        ffmpeg(
          "-framerate",
          fps,
          "-i",
          pattern,
          "-vf",
          `fps=15,scale=${target.gifWidth ?? 960}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
          "-loop",
          "0",
          gif,
        );
        ffmpeg(
          "-framerate",
          fps,
          "-i",
          pattern,
          "-c:v",
          "libx264",
          "-preset",
          "veryslow",
          "-tune",
          "animation",
          "-crf",
          "18",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          "-an",
          mp4,
        );
        copyFileSync(
          path.join(
            frames,
            readdirSync(frames)
              .filter((f) => f.endsWith(".png"))
              .sort()[target.posterFrame ?? 0],
          ),
          poster,
        );
        for (const file of [avif, webp, gif, mp4, poster])
          console.log(`✓ ${path.relative(root, file)} (${size(file)})`);
        // The README shows AVIF with a WebP fallback; the GIF, MP4 and PNG stay in renders/.
        if (flag("publish")) published.push(avif, webp);
      }

      if (target.kind === "still") {
        const dir = path.join(out, "stills", base);
        hf(
          "snapshot",
          target.html,
          "--at",
          String(target.at ?? 0),
          "--no-end",
          "--browser-gpu",
          "-o",
          dir,
        );
        const png = readdirSync(dir).find((f) => f.startsWith("frame-") && f.endsWith(".png"));
        const file = path.join(out, `${base}.png`);
        copyFileSync(path.join(dir, png), file);
        console.log(`✓ ${path.relative(root, file)} (${size(file)})`);
        if (flag("publish")) published.push(file);
      }
    }
  }
}

if (published.length) {
  mkdirSync(publishDir, { recursive: true });
  for (const file of published) copyFileSync(file, path.join(publishDir, path.basename(file)));
  console.log(`Published ${published.length} files to ${path.relative(process.cwd(), publishDir)}`);
}

function findPattern(dir) {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".png"))
    .sort();
  if (!files.length || !existsSync(path.join(dir, files[0])))
    throw new Error(`No frames in ${dir}`);
  const m = /^(.*?)(\d+)\.png$/.exec(files[0]);
  return `${m[1]}%0${m[2].length}d.png`;
}
