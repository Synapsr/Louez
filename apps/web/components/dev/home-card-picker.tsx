"use client";

import { useState } from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { isFeaturedHomeNextStep } from "@/components/dashboard/home/util.next-step";

import {
  HOME_CARD_PREVIEWS,
  HOME_CARD_PREVIEW_QUERY,
  HOME_CARD_PREVIEW_SEPARATOR,
  HOME_CARD_PREVIEW_SLUGS,
  parseHomeCardPreviewSlugs,
  type HomeCardPreviewSlug,
} from "./home-card-preview";

const PILL_CLASS =
  "bg-foreground text-background corner-full px-m py-xxs font-data text-body-xs opacity-80 hover:opacity-100";

/** The current choice, inverted (white on the ink pills) and ticked, in either column. */
const PICKED_CLASS =
  "aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:opacity-100 aria-pressed:ring-2 aria-pressed:ring-foreground";

/** The slugs a second card can take: `aucune` would mean no second card, which is its own choice. */
const SECOND_SLUGS = HOME_CARD_PREVIEW_SLUGS.filter((slug) => slug !== "aucune");

/** The first card forced when a second one is picked over the store's real card. */
const DEFAULT_FIRST: HomeCardPreviewSlug = "premier-produit";

/** A card that takes the row alone (FEATURED_HOME_NEXT_STEPS). */
const isFeatured = (slug: HomeCardPreviewSlug) => {
  const { step } = HOME_CARD_PREVIEWS[slug];
  return step !== null && isFeaturedHomeNextStep(step);
};

/**
 * What the home shows for the current `?carte=`, said on the closed pill. A featured card shows
 * alone: first, the second waits; second, it waits itself and the first shows alone.
 */
const describe = (current: string | null, slugs: HomeCardPreviewSlug[]) => {
  if (current === null) return "carte réelle";
  const [first, second] = slugs.filter((slug) => slug !== "aucune");
  if (!first) return "aucune carte";
  if (isFeatured(first)) {
    return second
      ? `1 carte mise en avant : ${first} (${second} attend)`
      : `1 carte mise en avant : ${first}`;
  }
  if (!second) return `1 carte : ${first} + nouveautés`;
  if (isFeatured(second)) return `1 carte : ${first} + nouveautés (${second} attend)`;
  return `2 cartes : ${first} + ${second}`;
};

/**
 * Development only, on the dashboard home: a pill that lists the next step cards and sets
 * `?carte=` (home-card-preview.ts), so every card can be looked at on a store that would show
 * none. Two columns: the first card, and the second beside it, "sans" for none (the card alone,
 * with the "Nouveautés" tile in the other half). Picking the first card again, or the same card
 * as second, also leaves it alone. A featured card (marked ★) shows alone across the row, as on
 * the home: the closed pill says which card waits.
 */
export const HomeCardPicker = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  if (pathname !== "/dashboard") return null;

  const current = searchParams.get(HOME_CARD_PREVIEW_QUERY);
  const slugs = parseHomeCardPreviewSlugs(current);
  const [first = null, second = null] = slugs;

  const pick = (next: HomeCardPreviewSlug[] | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next?.length) params.set(HOME_CARD_PREVIEW_QUERY, next.join(HOME_CARD_PREVIEW_SEPARATOR));
    else params.delete(HOME_CARD_PREVIEW_QUERY);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
  const pickFirst = (slug: HomeCardPreviewSlug) =>
    pick(second && slug !== first && slug !== second && slug !== "aucune" ? [slug, second] : [slug]);
  const pickSecond = (slug: HomeCardPreviewSlug | null) => {
    if (!slug || slug === first) return pick(first ? [first] : null);
    const base = first && first !== "aucune" ? first : DEFAULT_FIRST;
    pick(slug === base ? [base] : [base, slug]);
  };

  const pill = (label: string, picked: boolean, onClick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      aria-pressed={picked}
      className={`${PILL_CLASS} ${PICKED_CLASS}`}
    >
      {picked && "✓ "}
      {label}
    </button>
  );

  return (
    <div className="flex flex-col items-end gap-xxs">
      {open && (
        // Lifted clear of Next's dev "Issues" badge, which sits just above the pill.
        <div className="mb-[3.5rem] flex items-end gap-m">
          <div className="flex flex-col items-end gap-xxs">
            <span className="text-muted-foreground font-data text-body-xs">1re carte</span>
            {pill("carte réelle", current === null, () => pick(null))}
            {HOME_CARD_PREVIEW_SLUGS.map((slug) =>
              pill(isFeatured(slug) ? `★ ${slug}` : slug, slug === first, () => pickFirst(slug)),
            )}
          </div>
          <div className="flex flex-col items-end gap-xxs">
            <span className="text-muted-foreground font-data text-body-xs">2e carte</span>
            {pill("sans (+ nouveautés)", !!first && first !== "aucune" && !second, () =>
              pickSecond(null),
            )}
            {SECOND_SLUGS.map((slug) =>
              pill(isFeatured(slug) ? `★ ${slug}` : slug, slug === second, () => pickSecond(slug)),
            )}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        title="Cartes de l'accueil de développement : forcer une ou deux prochaines étapes (★ : mise en avant, seule sur la rangée)"
        className={PILL_CLASS}
      >
        {describe(current, slugs)} {open ? "▾" : "▴"}
      </button>
    </div>
  );
};
