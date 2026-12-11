"use client";

import { Suspense, useEffect, useState } from "react";

import { HomeCardPicker } from "./home-card-picker";

import {
  STATUS_PALETTE_ATTRIBUTE,
  STATUS_PALETTE_PROPOSALS,
  STATUS_PALETTE_QUERY,
  STATUS_PALETTE_STORAGE_KEY,
  type StatusPaletteId,
  isStatusPaletteId,
} from "./status-palettes";

import "./status-palettes.css";

const readStored = (): string | null => {
  try {
    return window.localStorage.getItem(STATUS_PALETTE_STORAGE_KEY);
  } catch {
    return null;
  }
};

const store = (id: StatusPaletteId | null) => {
  try {
    if (id) window.localStorage.setItem(STATUS_PALETTE_STORAGE_KEY, id);
    else window.localStorage.removeItem(STATUS_PALETTE_STORAGE_KEY);
  } catch {
    // Private window or blocked storage: the choice lasts for this page only.
  }
};

/** The proposal the URL asks for, else the one remembered; `actuel` (or nothing) means none. */
const resolvePalette = (): StatusPaletteId | null => {
  const asked = new URLSearchParams(window.location.search).get(STATUS_PALETTE_QUERY);
  if (asked !== null) {
    const id = isStatusPaletteId(asked) && asked !== "actuel" ? asked : null;
    store(id);
    return id;
  }
  const stored = readStored();
  return isStatusPaletteId(stored) && stored !== "actuel" ? stored : null;
};

const apply = (id: StatusPaletteId | null) => {
  if (id) document.documentElement.setAttribute(STATUS_PALETTE_ATTRIBUTE, id);
  else document.documentElement.removeAttribute(STATUS_PALETTE_ATTRIBUTE);
};

/**
 * Development only (app/layout.tsx mounts it behind NODE_ENV): `?statuts=<id>` on any page puts
 * a reservation status palette on the whole app, remembered in this browser until
 * `?statuts=actuel`. It sets `data-statuts` on <html>, which status-palettes.css keys off, and
 * shows a small tag while a proposal is on. The dashboard home's card picker sits beside it.
 */
export const StatusPaletteSwitcher = () => {
  const [active, setActive] = useState<StatusPaletteId | null>(null);

  useEffect(() => {
    const sync = () => {
      const id = resolvePalette();
      apply(id);
      setActive(id);
    };
    sync();
    // Client navigations keep the attribute; a link carrying ?statuts= is followed on popstate
    // and on the next full load.
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const palette = active
    ? STATUS_PALETTE_PROPOSALS.find((proposal) => proposal.id === active)
    : undefined;

  const clear = () => {
    store(null);
    apply(null);
    setActive(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has(STATUS_PALETTE_QUERY)) {
      url.searchParams.delete(STATUS_PALETTE_QUERY);
      window.history.replaceState(window.history.state, "", url);
    }
  };

  return (
    <div className="fixed end-2 bottom-2 z-[2147483000] flex items-end gap-xxs">
      {/* useSearchParams needs a boundary: the picker appears once the URL is read. */}
      <Suspense fallback={null}>
        <HomeCardPicker />
      </Suspense>
      {active && (
        <button
          type="button"
          onClick={clear}
          title="Palette de statuts de développement : revenir à l'actuelle"
          className="bg-foreground text-background corner-full px-m py-xxs font-data text-body-xs opacity-80 hover:opacity-100"
        >
          statuts : {palette?.label ?? active} ×
        </button>
      )}
    </div>
  );
};
