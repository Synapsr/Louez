# Graphical install

Rewrote 1,039 source files and wrote the project files in `apps/web/graphical`.

## Use sites

| Family | Rewritten | Removed | Skipped | Tokens | Kept | Preserved |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| border-width | 723 | 0 | 1 | 0 | 0 | 10 |
| color | 18 | 0 | 0 | 18 | 134 | 369 |
| font-family | 68 | 0 | 0 | 0 | 0 | 3 |
| font-size | 3,006 | 0 | 0 | 0 | 0 | 40 |
| font-weight | 607 | 0 | 0 | 881 | 0 | 27 |
| letter-spacing | 16 | 119 | 0 | 0 | 18 | 5 |
| line-height | 2 | 196 | 0 | 0 | 1 | 40 |
| radius | 1,656 | 0 | 0 | 0 | 0 | 112 |
| shadow | 0 | 0 | 0 | 12 | 27 | 68 |
| spacing | 8,064 | 0 | 0 | 0 | 1 | 199 |
| token | 67 | 0 | 0 | 0 | 0 | 0 |

Removed: line heights and tracking a text style carries instead. Tokens: uses of the app’s own tokens, such as `bg-background`, which follow the token once it aliases a Graphical one, and classes that already have Graphical’s name, such as `font-medium`. Kept: values the conversion keeps as authored. Preserved: values the analysis preserved, such as content colors, artwork, state recipes and dynamic values.

## Units

| Family | Values | Units | Multiples | Kept |
| --- | ---: | ---: | ---: | ---: |
| Colors | 16 | 10 | 0 | 0 |
| Text sizes | 27 | 12 | 0 | 0 |
| Font weights | 9 | 3 | 0 | 0 |
| Letter spacing | 14 | 4 | 0 | 6 |
| Spacing | 39 | 7 | 15 | 1 |
| Corners | 22 | 5 | 0 | 0 |
| Borders | 5 | 3 | 0 | 0 |
| Shadows | 16 | 3 | 0 | 11 |

## Style coverage

- `apps/web/app/(dashboard)/dashboard/ai-credits/perks/advisor-miniature.tsx:82`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./perks.module.css, which is analyzed and converted as CSS.
- `apps/web/app/(dashboard)/dashboard/ai-credits/perks/advisor-miniature.tsx:90`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./perks.module.css, which is analyzed and converted as CSS.
- `apps/web/app/(dashboard)/dashboard/ai-credits/perks/photo-compare.tsx:80`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./perks.module.css, which is analyzed and converted as CSS.
- `apps/web/app/(dashboard)/dashboard/ai-credits/perks/voice-miniature.tsx:53`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./perks.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/ai-mascot/ai-mascot.tsx:83`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./ai-mascot.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/ai-mascot/ai-mascot.tsx:91`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./ai-mascot.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/ai-mascot/ai-mascot.tsx:92`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./ai-mascot.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/ai-mascot/ai-mascot.tsx:102`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./ai-mascot.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/ai-mascot/ai-mascot.tsx:103`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./ai-mascot.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/settings-nav-unfinished-marker.tsx:77`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./settings-nav-unfinished-marker.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/settings-nav-unfinished-marker.tsx:90`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./settings-nav-unfinished-marker.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/settings-nav-unfinished-marker.tsx:96`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./settings-nav-unfinished-marker.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:22`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:23`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:27`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:28`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/feature-visual.tsx:146`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./feature-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:35`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:36`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:37`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/feature-visual.tsx:147`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./feature-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:43`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:44`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:44`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:45`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:45`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:45`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:47`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:55`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:55`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:55`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/advisor-visual.tsx:61`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./advisor-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:24`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:26`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:27`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:29`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/feature-visual.tsx:148`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./feature-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:32`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:34`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:38`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:41`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:56`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:57`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/e-invoicing-visual.tsx:62`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./e-invoicing-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/feature-visual.tsx:134`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./feature-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/feature-visual.tsx:135`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./feature-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/feature-visual.tsx:136`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./feature-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/feature-visual.tsx:136`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./feature-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/feature-visual.tsx:137`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./feature-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/feature-visual.tsx:137`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./feature-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:25`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:26`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:29`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:40`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:41`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:49`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:51`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:52`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:57`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:60`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:61`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:62`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:73`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:76`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:77`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/review-booster-visual.tsx:81`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./review-booster-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:60`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:61`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:62`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:63`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:64`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:69`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:71`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:72`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:77`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:87`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:88`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.
- `apps/web/components/dashboard/shared/feature-intro/voice-visual.tsx:95`: The class source styles is imported from outside the analyzed files. Include its source root or review its class mapping manually. Reviewed: CSS Modules class lookup: its declarations live in ./voice-visual.module.css, which is analyzed and converted as CSS.

## Font classes

- `font-sans` → `font-body`
- `font-mono` → `font-data`

## Skipped sites

### no-class (1)

Graphical has no class for this utility.

- `apps/web/app/(dashboard)/onboarding/branding/brand-color-field.tsx:66` `outline-2` (border-width; outline widths have no Graphical class)

## Text style overrides

0 already present in source; 48 retained during this conversion.

These stay beside their text style, so the inspector shows each as an override of it.

- `apps/web/app/(dashboard)/dashboard/ai-credits/ai-credits-offer-banner.tsx:56` `tracking-[0.08em]` on Body S: a value kept as authored
- `apps/web/app/(dashboard)/dashboard/ai-credits/ai-credits-plan-card.tsx:77` `leading-none` on Body XL: leading that sets a box’s height
- `apps/web/app/(dashboard)/dashboard/ai-credits/ai-credits-plan-card.tsx:87` `leading-none` on Body XXL: leading that sets a box’s height
- `apps/web/app/(dashboard)/dashboard/ai-credits/ai-credits-recap.tsx:55` `leading-none` on Body XL: leading that sets a box’s height
- `apps/web/app/(dashboard)/dashboard/products/[id]/components/reservations-timeline/product-reservations-timeline.tsx:996` `leading-none` on Body XS: leading that sets a box’s height
- `apps/web/app/(dashboard)/dashboard/products/[id]/components/reservations-timeline/product-reservations-timeline.tsx:1022` `leading-none` on Body XS: leading that sets a box’s height
- `apps/web/app/(dashboard)/dashboard/products/components/product-promotion-field.tsx:115` `leading-none` on Body L: leading that sets a box’s height
- `apps/web/app/(dashboard)/dashboard/reservations/calendar/planning-timeline.tsx:756` `leading-none` on Body XS: leading that sets a box’s height
- `apps/web/app/(dashboard)/dashboard/reservations/calendar/planning-timeline.tsx:830` `leading-none` on Body XS: leading that sets a box’s height
- `apps/web/app/(dashboard)/dashboard/settings/integrations/components/integrations-catalog-view.tsx:193` `tracking-wider` on Body S: a value kept as authored
- `apps/web/app/(dashboard)/dashboard/settings/integrations/components/integrations-catalog-view.tsx:233` `tracking-wider` on Body S: a value kept as authored
- `apps/web/app/(dashboard)/dashboard/settings/integrations/components/integrations-catalog-view.tsx:280` `tracking-wider` on Body S: a value kept as authored
- `apps/web/app/(dashboard)/onboarding/_components/founder-note-panel.tsx:27` `tracking-wider` on Body S: a value kept as authored
- `apps/web/app/(dashboard)/onboarding/_components/reeent-intro-panel.tsx:24` `tracking-wider` on Body S: a value kept as authored
- `apps/web/app/(dashboard)/onboarding/branding/brand-color-field.tsx:113` `tracking-xl` on Body M: tracking more than a step from the style’s
- `apps/web/components/dashboard/ai-chat/chat-history.tsx:184` `tracking-wider` on Body XS: a value kept as authored
- `apps/web/components/dashboard/ai-chat/chat-surface.tsx:104` `leading-none` on Body M: leading that sets a box’s height
- `apps/web/components/dashboard/dashboard-navigation.tsx:303` `leading-none` on Body S: leading that sets a box’s height
- `apps/web/components/dashboard/dashboard-navigation.tsx:452` `leading-none` on Body S: leading that sets a box’s height
- `apps/web/components/dashboard/home/day-agenda.tsx:64` `tracking-wider` on Body S: a value kept as authored
- `apps/web/components/dashboard/home/product-summary.tsx:47` `tracking-wider` on Body S: a value kept as authored
- `apps/web/components/dashboard/home/reeent-payments-banner.tsx:40` `leading-none` on Body S: leading that sets a box’s height
- `apps/web/components/dashboard/mobile-tab-bar.tsx:83` `leading-none` on Body XS: leading that sets a box’s height
- `apps/web/components/dashboard/mobile-tab-bar.tsx:83` `tracking-s` on Body XS: tracking more than a step from the style’s
- `apps/web/components/dashboard/mobile-tab-bar.tsx:192` `leading-none` on Body XS: leading that sets a box’s height
- `apps/web/components/dashboard/push-notification-preview.tsx:22` `leading-none` on Body S: leading that sets a box’s height
- `apps/web/components/dashboard/reservations-timeline/timeline-filter-badge.tsx:11` `leading-none` on Body XS: leading that sets a box’s height
- `apps/web/components/dashboard/settings-section.tsx:79` `leading-none` on Body L: leading that sets a box’s height
- `apps/web/components/dashboard/shared/feature-intro/feature-intro.tsx:217` `tracking-[0.04em]` on Body S: a value kept as authored
- `apps/web/components/dashboard/welcome-overlay.tsx:185` `tracking-[-0.04em]` on Display S: a value kept as authored
- `apps/web/components/online-store/editor/online-store-top-bar.tsx:69` `leading-none` on Body S: leading that sets a box’s height
- `apps/web/components/online-store/sketch/sketch-phone-status-bar.tsx:23` `leading-none` on Body L: leading that sets a box’s height
- `apps/web/components/online-store/sketch/sketch-seo-page.tsx:42` `tracking-wider` on Body S: a value kept as authored
- `apps/web/components/online-store/sketch/sketch-seo-page.tsx:80` `tracking-wider` on Body S: a value kept as authored
- `apps/web/components/storefront/advisor/preview/advisor-preview-frame.tsx:58` `tracking-xs` on Body M: tracking more than a step from the style’s
- `apps/web/components/storefront/store-footer.tsx:38` `tracking-wider` on Body S: a value kept as authored
- `packages/ui/src/components/card.tsx:128` `leading-none` on Body L: leading that sets a box’s height
- `packages/ui/src/components/command.tsx:186` `tracking-widest` on Body S: a value kept as authored
- `packages/ui/src/components/dialog.tsx:418` `leading-none` on Body XL: leading that sets a box’s height
- `packages/ui/src/components/drawer.tsx:350` `leading-none` on Body XL: leading that sets a box’s height
- …and 8 more in install-report.json.

## Cleanup

Install replaced 2 conditionals whose choices it made the same with the classes they choose either way (see Choices that now match), grouped 509 long class lists by layout, box, type and appearance, then states.

## Choices that now match

The conversion gave these options the same classes. Check each was meant to: if not, give one option its own step; if so, the option may no longer be needed. Install removes no options.

- `apps/web/components/online-store/sketch/sketch-home-page.tsx:135` `phone`: `text-base`, `text-lg` → `text-body-l`. Collapsed.
- `apps/web/components/online-store/sketch/sketch-home-page.tsx:145` `phone`: `text-base`, `text-lg` → `text-body-l`. Collapsed.
- `apps/web/components/storefront/ui/price.tsx:30` `AMOUNT_CLASS_NAMES` (`md`, `lg`): `text-base`, `text-lg` → `text-body-l`.

## Spacing multiples

Spacing past the largest step is written as a multiple of it. Name the large ones in a few places for what they are, such as `--page-gutter` or `--toolbar-clearance`: a custom property in a CSS rule beside the layout, with its responsive values, that the layout reads through `var(--page-gutter)`. A multiple used widely is ordinary spacing the scale doesn’t reach: raise it rather than naming it. Steps such as `gap-m` and `px-l` stay as classes.

| Multiple | Value | Uses | Files | Most used as |
| --- | ---: | ---: | ---: | --- |
| XXL × 4/3 | 32px | 159 | 97 | `py-[calc(var(--space-xxl)*4/3)]` (24), `lg:px-[calc(var(--space-xxl)*4/3)]` (20), `space-y-[calc(var(--space-xxl)*4/3)]` (17), `gap-[calc(var(--space-xxl)*4/3)]` (13) |
| XXL × 2 | 48px | 58 | 44 | `py-[calc(var(--space-xxl)*2)]` (21), `pr-[calc(var(--space-xxl)*2)]` (6), `sm:py-[calc(var(--space-xxl)*2)]` (5), `sm:pb-[calc(var(--space-xxl)*2)]` (4) |
| XXL × 5/3 | 40px | 39 | 28 | `py-[calc(var(--space-xxl)*5/3)]` (8), `gap-[calc(var(--space-xxl)*5/3)]` (5), `pr-[calc(var(--space-xxl)*5/3)]` (5), `pl-[calc(var(--space-xxl)*5/3)]` (4) |
| XXL × 1.5 | 36px | 21 | 8 | `pt-[calc(var(--space-xxl)*1.5)]` (9), `data-inset:ps-[calc(var(--space-xxl)*1.5)]` (3), `ms-[calc(var(--space-xxl)*1.5)]` (2), `max-sm:pl-[calc(var(--space-xxl)*1.5)]` (1) |
| XXL × 1.25 | 30px | 16 | 14 | `pr-[calc(var(--space-xxl)*1.25)]` (4), `space-y-[calc(var(--space-xxl)*1.25)]` (2), `pl-[calc(var(--space-xxl)*1.25)]` (1), `sm:ps-[calc(var(--space-xxl)*1.25)]` (1) |
| XXL × 8/3 | 64px | 14 | 13 | `sm:py-[calc(var(--space-xxl)*8/3)]` (6), `py-[calc(var(--space-xxl)*8/3)]` (2), `md:-mt-[calc(var(--space-xxl)*8/3)]` (2), `pb-[calc(var(--space-xxl)*8/3)]` (2) |
| XXL × 7/3 | 56px | 14 | 12 | `pe-[calc(var(--space-xxl)*7/3)]` (3), `sm:ms-[calc(var(--space-xxl)*7/3)]` (2), `-mt-[calc(var(--space-xxl)*7/3)]` (2), `sm:pt-[calc(var(--space-xxl)*7/3)]` (2) |
| XXL × 1.75 | 42px | 8 | 8 | `pr-[calc(var(--space-xxl)*1.75)]` (4), `ml-[calc(var(--space-xxl)*1.75)]` (1), `@min-[15rem]/check:ps-[calc(var(--space-xxl)*1.75)]` (1), `pe-[calc(var(--space-xxl)*1.75)]` (1) |
| XXL × 4 | 96px | 7 | 7 | `pb-[calc(var(--space-xxl)*4)]` (3), `pt-[calc(var(--space-xxl)*4)]` (3), `@md/grid:pointer-coarse:pe-[calc(var(--space-xxl)*4)]` (1) |
| XXL × 10/3 | 80px | 5 | 5 | `pr-[calc(var(--space-xxl)*10/3)]` (1), `pb-[calc(var(--space-xxl)*10/3)]` (1), `pt-[calc(var(--space-xxl)*10/3)]` (1), `mb-[calc(var(--space-xxl)*10/3)]` (1) |
| XXL × 2.25 | 54px | 3 | 3 | `ms-[calc(var(--space-xxl)*2.25)]` (2), `@md/section:ps-[calc(var(--space-xxl)*2.25)]` (1) |
| XXL × 6 | 144px | 2 | 2 | `pb-[calc(var(--space-xxl)*6)]` (2) |
| XXL × 20/3 | 160px | 1 | 1 | `@min-[40rem]/feature:pr-[calc(var(--space-xxl)*20/3)]` (1) |
| XXL × 14/3 | 112px | 1 | 1 | `sm:pb-[calc(var(--space-xxl)*14/3)]` (1) |
| XXL × 3.5 | 84px | 1 | 1 | `max-sm:ps-[calc(var(--space-xxl)*3.5)]` (1) |

## Kept values

- `0.08em` (spacing): unreadable
- `-0.04em` (letter-spacing): range
- `0.1em` (letter-spacing): range
- `0.04em` (letter-spacing): range
- `0.05em` (letter-spacing): range
- `0.06em` (letter-spacing): range
- `0.08em` (letter-spacing): range
- `0 0 0 0.5px oklch(0 0 0/12%)` (shadow): edge
- `0 0 0 0.5px oklch(0 0 0/14%),0 1px 2px oklch(0 0 0/6%),0 10px 24px -12px oklch(0 0 0/22%)` (shadow): edge
- `0 0 0 0.5px oklch(0 0 0/14%),0 1px 2px oklch(0 0 0/6%),0 10px 24px -12px oklch(0 0 0/28%)` (shadow): edge
- `0 0 0 0.5px oklch(1 0 0/16%)` (shadow): edge
- `0 0 0 0.5px oklch(1 0 0/16%),0 10px 24px -12px oklch(0 0 0/60%)` (shadow): edge
- `0 0 0 9999px rgb(8 11 18/64%)` (shadow): edge
- `0 0 1px 0px rgba(0,0,0,0.1),0 0 0px 0.25px rgba(0,0,0,0.1)` (shadow): edge
- `inset 0 0 0 1px rgb(0 0 0/0.1)` (shadow): inset
- `inset 0 0 0 1px rgb(0 0 0/0.06)` (shadow): inset
- `inset 0 0 0 1px rgb(0 0 0/0.12)` (shadow): inset
- `inset 0 1px 0 --theme(--color-white/22%)` (shadow): inset
- `#f3f1ed` (color, `--accent`): unsafe

## Warnings

- 79 color token definitions outside the color scope `.theme-lagon` keep their authored values, such as `apps/web/app/styles/dashboard-theme.css:2`, `apps/web/app/styles/dashboard-theme.css:3`, `apps/web/app/styles/dashboard-theme.css:4`. Only rules in `.theme-lagon` take Graphical’s colors.
- Install found no Prettier, so the files it rewrote keep its own formatting. Run the project’s formatter on them.

## Left to the agent

- Load `apps/web/graphical/generated/theme.css` before the app’s styles. Install rewrote the token definitions written in CSS as aliases; also load `apps/web/graphical/generated/aliases.css`, which supplies JavaScript-defined tokens and backing values for mode-pinned CSS tokens. Remove the original JavaScript definitions it replaces. Semantic names such as `bg-background` stay as aliases.
- Import `apps/web/graphical/generated/tailwind-theme.css` right after `@import "tailwindcss"`.
- Pass `apps/web/graphical/generated/tailwind-merge.cjs` to the app’s `extendTailwindMerge`, and have every `cn()` use that merger.
- Resolve the skipped sites, install the theme’s fonts and mount the editor.
- Check the running app. This report and `graphical-install --check` read source, so they show the conversion is complete, not that the app runs. Load the home page and one other page with the dev server: each renders with the editor mounted, and the browser console and the framework’s error overlay show no errors. A page can answer HTTP 200 while a client error stops the editor from loading.
