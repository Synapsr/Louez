/**
 * The most WebGL contexts the page's skies hold at once. A browser keeps a page's contexts up to
 * a cap of its own and loses the oldest past it, a map's included: the skies stay well under.
 */
export const MAX_LIVE_SKIES = 4;

export interface SkySlot {
  /** Whether the sky moves now: animated, on screen, in a shown page. */
  isActive: () => boolean;
  /** Frees the sky's context, its poster showing again. */
  evict: () => void;
}

/** Keeps the skies' contexts under `max`. */
export const createSkySlots = (max = MAX_LIVE_SKIES) => {
  // In the order the skies last drew: the first drew longest ago.
  const held = new Set<SkySlot>();
  return {
    /**
     * Frees skies until one more context fits: idle ones first, then the one that drew longest
     * ago. Called before a sky makes its context.
     */
    makeRoom: () => {
      while (held.size >= max) {
        const slots = [...held];
        const freed = slots.find((slot) => !slot.isActive()) ?? slots[0];
        if (!freed) return;
        held.delete(freed);
        freed.evict();
      }
    },
    /** Holds the sky's context, as the one drawn last. Called when it is made and at each frame. */
    hold: (slot: SkySlot) => {
      held.delete(slot);
      held.add(slot);
    },
    release: (slot: SkySlot) => {
      held.delete(slot);
    },
  };
};
