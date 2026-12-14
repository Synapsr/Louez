# Louez motion

Launch films and README loops for Louez, built from code in the new art direction
(`docs/design/DA.md`): real Louez screens rebuilt in HTML and CSS with the app's own tokens,
animated with one GSAP timeline per film, and rendered frame by frame with
[HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0).

| Composition            | What it is                                                                                                                                                                                                  | Size                                | Languages            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | -------------------- |
| `a30.html`             | « Le loueur »: 30 s film for rental business owners. One booking travels the whole product; its sky changes with each step, then opens into the promise.                                                    | 1920 × 1080, 60 fps                 | fr, en               |
| `b30.html`             | « Open source »: 30 s film for developers and self-hosters. Three commands, the instance opens as light, one function behind the dashboard, the REST API and MCP, an agent's request approved by the owner. | 1920 × 1080, 60 fps                 | en, fr               |
| `readme-hero.html`     | README hero loop: a booking from « Demande à traiter » to « Rendue ».                                                                                                                                       | 1600 × 900, 30 fps, 9.6 s, seamless | en, fr × light, dark |
| `readme-selfhost.html` | README loop: the three commands and the first screen of a self-hosted instance.                                                                                                                             | 1600 × 900, 30 fps, seamless        | en, fr               |
| `readme-agents.html`   | README loop: dashboard, REST and MCP reach one procedure; an agent's overbooking waits for the owner.                                                                                                       | 1600 × 900, 30 fps, seamless        | en, fr               |
| `social-preview.html`  | GitHub social preview.                                                                                                                                                                                      | 1280 × 640                          | en                   |

## Run it

```bash
pnpm install
pnpm --filter @louez/motion assets   # fonts, skies, photos, GSAP, the Matière runtime → generated/
pnpm --filter @louez/motion bundle   # src/ → generated/motion.js and generated/app.css (rerun after edits)
pnpm --filter @louez/motion render   # every target of targets.mjs, every language → renders/
pnpm --filter @louez/motion render a30 --lang en
pnpm --filter @louez/motion render readme --publish   # also copies the README files to .github/assets/motion
```

Renders need Chrome with a GPU (HyperFrames picks it up; `--browser-gpu` is passed). The
HyperFrames CLI version is pinned in `package.json` (`config.hyperframes`) and runs with its
telemetry off. A 30 s film renders in about a minute on a recent GPU. To look at frames without
rendering a video: `node scripts/hf.mjs snapshot a30.html --at 2.7,9.2,23 --browser-gpu`.

## How it is built

- `src/lib/` — the clock (100 BPM, frames at 60 fps), the DA's easing curves, word reveals,
  frame-exact typing and carets, and `sky.js`, which draws the app's live Ciels with its own
  WebGL runtime (`apps/web/lib/matiere-lite.min.js`) at the film's exact time.
- `src/ui/` — the pieces of Louez the films show, rebuilt with the app's values: the dashboard,
  the reservation card, the counter card, the storefront, the return inspection, the orb,
  buttons and badges.
- `src/films/` — one module per composition, scene by scene, and the copy of each film in both
  languages (`*-copy.js`, the app's own strings).
- `targets.mjs` — what `pnpm render` produces.

Rules the code keeps: one live sky at a time and always under its grain; text never sits on a
sky without the app's veil; Outremer only for notifications; the logo in ink; every claim on
screen is true for the product today.

Demo data comes from the ski demo store (`apps/web/lib/demo/verticals/ski.ts`); every person
shown is invented.
