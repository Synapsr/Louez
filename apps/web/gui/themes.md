# Theme references

What the Graphical import installed in Louez's web app. The project is `apps/web/graphical/`: paths below are relative to `apps/web/` unless they start with `packages/`.

## Active theme

- One theme, **Louez**: `graphical/themes/graphical.json`, active in `graphical/project.json`.
- `graphical/generated/theme.css` holds its variables. Don't edit it: change the theme (editor or graphical-adopt), then run `npx graphical-install --theme graphical` from the monorepo root with `--root .`.
- The role map is `graphical/role-map.json`: profile shadcn, mode strategy `{ "kind": "class", "dark": "dark" }` (next-themes puts `.dark` on `<html>`), color scope `.theme-lagon`.

## Two scopes: structure is shared, colors are not

- **Structure** (type scale, spacing, corners, strokes, weights) is the same for the back office and the storefronts: Graphical's classes and variables everywhere.
- **Colors**: the back office (`.theme-lagon`, put on `<html>` by `LagonThemeRoot`, see `docs/design/DA.md`) takes Graphical's colors. Storefronts keep the colors authored in `packages/ui/src/styles/globals.css` (`:root`, `.light`, `.dark`) and each store's inline primary and ring.
- So `theme.css` puts light colors at `:root` and dark colors under `.dark .theme-lagon, .dark.theme-lagon`: outside `.theme-lagon`, Graphical's color variables never switch to dark. Don't paint storefront UI with Graphical color classes (`bg-neutral-*`, `text-color-1`); use the app's semantic tokens (`bg-background`, `text-muted-foreground`), which each scope defines.
- Load order (`app/globals.css`): Tailwind, `generated/tailwind-theme.css`, …, `generated/theme.css`, `@louez/ui/styles` (its `:root:not(.theme-lagon, .dark), .light:not(.theme-lagon)` and `.dark` `--success` and `--warning` win for storefronts only), `generated/aliases.css` (`--destructive` and `--destructive-foreground` under `.theme-lagon`), `styles/dashboard-theme.css`.

## Colors (back office)

| Token        | Light     | Dark      |
| ------------ | --------- | --------- |
| `color-1`    | `#4435f8` | `#5d6aff` |
| `neutral-1`  | `#ffffff` | `#161513` |
| `neutral-2`  | `#f9f8f6` | `#1b1a18` |
| `neutral-3`  | `#f3f1ed` | `#24221f` |
| `neutral-4`  | `#ece9e5` | `#2b2926` |
| `neutral-5`  | `#e4e1dd` | `#3a3734` |
| `neutral-6`  | `#adaaa7` | `#54524f` |
| `neutral-7`  | `#888682` | `#6e6b68` |
| `neutral-8`  | `#6e6b68` | `#a8a49e` |
| `neutral-9`  | `#373532` | `#d3d0cd` |
| `neutral-10` | `#100e0b` | `#f3f1ed` |
| `success`    | `#009966` | `#00bc7d` |
| `warning`    | `#f0b100` | `#fcbb00` |
| `error`      | `#e40014` | `#ff6467` |

Each has `-translucent` (40%) and `-transparent` (20%) levels, except `neutral-10-transparent` (5% light, 8% dark, the ink tints `.theme-lagon` authors) and dark `warning` (10% and 6%). The primary action is `neutral-10`; `--on-*` variables give the readable foreground on each color.

`.theme-lagon` reads the theme's `--success` and `--warning` in both modes: the storefront's fixed fills sit on `:root:not(.theme-lagon, .dark), .light:not(.theme-lagon)` (next-themes puts `light` on `<html>` in the back office too) and `.dark` in `@louez/ui` (ΔE 0.1 from the theme's in light, so nothing moves before `<html>` gets the class). The role map never points at `--success` or `--warning`: they share the theme's names.

### App tokens and the Graphical token each aliases

Defined in `packages/ui/src/styles/globals.css` under `.theme-lagon` and `.dark .theme-lagon`:

| App token                                          | Light                    | Dark                     |
| -------------------------------------------------- | ------------------------ | ------------------------ |
| `--background`                                     | `neutral-1`              | `neutral-1`              |
| `--foreground`, `--ring`                           | `neutral-10`             | `neutral-10`             |
| `--card`                                           | `neutral-1`              | `neutral-2`              |
| `--primary`, `--primary-ink`                       | `neutral-10` (primary)   | `neutral-10`             |
| `--primary-foreground`                             | `on-neutral-10`          | `on-neutral-10`          |
| `--muted`                                          | `neutral-3`              | `neutral-3`              |
| `--muted-foreground`                               | `neutral-8`              | `neutral-8`              |
| `--well-hover`                                     | `neutral-4`              | `neutral-4`              |
| `--accent` (the translucent hover layer)           | `neutral-10-transparent` | `neutral-10-transparent` |
| `--control` (edge of switches, radios, checkboxes) | `neutral-7`              | `neutral-7`              |
| `--border`                                         | `neutral-4`              | `neutral-10-transparent` |
| `--input`                                          | `neutral-5`              | `neutral-10-transparent` |
| `--sidebar`                                        | `neutral-3`              | `neutral-1`              |
| `--sidebar-border`                                 | `neutral-5`              | `neutral-10-transparent` |
| `--info`                                           | `color-1`                | `color-1`                |
| `--destructive` (aliases.css)                      | `error`                  | `error`                  |
| `--destructive-foreground` (aliases.css)           | `neutral-2`              | `neutral-10`             |

There are no `--popover`, `--well`, `--action`, `--secondary`, `--notification` or `--sidebar-primary`/`-accent`/`-ring`/`-foreground` roles any more: a popup is a card (`bg-card`), a zone is `bg-muted`, the action is the primary, notifications are `info`, a hovered row is `accent`.

Derived in `globals.css` with `color-mix` (not in the role map, they follow the theme's colors through `var()`):

| App token           | Light                  | Dark                   |
| ------------------- | ---------------------- | ---------------------- |
| `--info-ink`        | `color-1`              | `color-1` 70 % + white |
| `--success-ink`     | `success` 80 % + black | `success`              |
| `--warning-ink`     | `warning` 65 % + black | `warning`              |
| `--destructive-ink` | `error` 85 % + black   | `error` 60 % + white   |
| `--primary-hover`   | `neutral-9`            | `#ffffff`              |
| `--brand-outremer`  | `color-1`              | `color-1` 70 % + white |
| `--brand-stone`     | `neutral-9`            | `neutral-9`            |

`text-success`, `text-warning`, `text-destructive` and `text-info` read these inks (an `@layer utilities` rule in `globals.css`); `bg-`, `border-` and `fill-` keep the bright fill.

Kept as authored (`fixed` in the role map): `--chart-1`, `--chart-2`, `--season-1`…`--season-4`, and three `.theme-lagon` tokens no Graphical color carries in both modes: `--info-foreground` (white in both modes), `--photo-ground` (a light ground for photos at night), `--primary-hover` (brightens to white in dark).

Content keeps its own colors: white and black (scrims, photo overlays, the QR code, the signature pad), the AI rose, third-party brands, store-palette previews (`components/online-store/`, onboarding previews, the partner space), e-mail previews and artwork. See `graphical/install/analyze-styles.mjs`.

## Typography

| Role    | Family                                                                | Regular / Medium / Heavy |
| ------- | --------------------------------------------------------------------- | ------------------------ |
| Body    | `"Inter Variable", "Inter Variable Fallback", sans-serif`             | 420 / 500 / 560          |
| Display | same                                                                  | 420 / 500 / 560          |
| Data    | `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace` | 420 / 500 / 560          |

Inter is the app's own variable face (`/fonts/Inter-4.1/web/InterVariable.woff2`, weights 100–900, `@font-face` in `packages/ui/src/styles/globals.css`); the data role is a system stack. `--font-sans` aliases `--font-body` and `--font-mono` aliases `--font-data`.

The weights are DA.md's: body 420, titles and labels 500, heavy 560. In the back office (`.theme-lagon` in `packages/ui/src/styles/globals.css`), `h1`–`h3` take `--weight-display-medium` whatever their weight class, and Tailwind's `font-semibold` and `font-bold`, where they remain, read `--weight-body-heavy` and 60 above it (620), through `--font-weight-semibold` and `--font-weight-bold`. Storefronts keep Tailwind's 600 and 700 for those two. Install refits body weights to the source, so after a re-import set them back in `graphical/themes/graphical.json` (see `graphical/install/import.mjs`).

| Step  | Body size / line | Display size / line |
| ----- | ---------------- | ------------------- |
| `xxs` | 8 / 11px         | 26 / 28px           |
| `xs`  | 10 / 13px        | 30 / 33px           |
| `s`   | 12 / 17px        | 36 / 39px           |
| `m`   | 14 / 21px        | 42 / 45px           |
| `l`   | 17 / 23px        | 49 / 53px           |
| `xl`  | 21 / 24px        | 57 / 62px           |
| `xxl` | 24 / 26px        | 67 / 72px           |

## Spacing, corners, strokes, shadows

- Spacing: `zero` 0, `xxs` 2, `xs` 4, `s` 6, `m` 8, `l` 12, `xl` 16, `xxl` 24px. Past XXL, multiples such as `py-[calc(var(--space-xxl)*4/3)]` (32px).
- Corners: `zero` 0, `xs` 2, `s` 6, `m` 8, `l` 12, `xl` 16px, `full`. `--radius` aliases `--radius-m`.
- Strokes: `none` 0, `s` 1, `m` 2, `l` 4px.
- Shadows: `shadow-s`, `shadow-m`, `shadow-l` are the inputs of the app's `hairline`, `raised` and `overlay` in Lagon light (packages/ui globals.css); the app's five levels (`shadow-none`, `shadow-hairline`, `shadow-card`, `shadow-raised`, `shadow-overlay`, plus the `shadow-key` exception) stay its own, and the night lifts are hand-written. `--border-shadow-*`, `--surface-*-shadow` and `--shadow-none` are generated and unused (hidden on the design-system page, not deleted).

`--radius-xl` is Graphical's (16px), not Tailwind's `rounded-xl` step: read `var(--radius-l)` for 12px.

## Tailwind 4 classes

From `graphical/generated/tailwind-theme.css`:

- Text: `text-body-{step}`, `text-display-{step}` (size, line height and tracking together). Fonts: `font-body`, `font-display`, `font-data`. Weights: `font-regular`, `font-medium`, `font-heavy`. Tracking: `tracking-{xs…xl}`.
- Spacing: `p-`, `m-`, `gap-`, `space-` with `zero`, `xxs`…`xxl`. Sizes (`w-`, `h-`, `size-`, `max-w-`) keep Tailwind's scale.
- Corners: `corner-{step}` and sides (`corner-t-m`, `corner-bl-s`). Strokes: `edge-{step}` and sides (`edge-b-s`); the border color stays `border-*`.
- Colors: `bg-`, `text-`, `border-` with `color-1`, `neutral-1`…`neutral-10`, `success`, `warning`, `error` and their levels. Back office only; prefer the app's semantic tokens.

`cn()` (`packages/utils/src/cn.ts`, re-exported by `apps/web/lib/utils.ts`) merges these classes through `packages/utils/src/graphical-tailwind-merge.ts`, a copy of `graphical/generated/tailwind-merge.cjs`: copy it again after a package update.

## Shared components

`packages/ui` is the shared component library, used by both scopes. The back-office look of its components (pills, badges, tabs, inputs) is in the `.theme-lagon` rules of `packages/ui/src/styles/globals.css`. Appearance maps the sidebar (`[data-slot="sidebar-container"], [data-sidebar="sidebar"]`, background `--sidebar`, border `--sidebar-border`) and cards (`[data-slot="card"]`, background `--card`), starting subtle navigation, cards grouping and outlined surfaces.

## Editor

Development only, back office only: `graphical/editor-root.tsx` (mounted in the `(auth)` and `(dashboard)` layouts; storefronts get no editor) loads `graphical/development-editor.tsx`, which loads `graphical/installed-editor.tsx`. Each developer signs in with their own Graphical account in the panel.
