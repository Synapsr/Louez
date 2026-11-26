/**
 * Only one orb animates at a time in the whole app: the one that woke up
 * last. Claiming hands the shader over and tells the previous orb to freeze
 * back to its SVG. Plain module state, read only from effects (never while
 * rendering), so it stays out of the server render.
 */
let current: symbol | null = null;
const onPreempt = new Map<symbol, () => void>();

export const claimOrb = (id: symbol, preempted: () => void) => {
  if (current && current !== id) {
    const previous = onPreempt.get(current);
    onPreempt.delete(current);
    previous?.();
  }
  current = id;
  onPreempt.set(id, preempted);
};

export const releaseOrb = (id: symbol) => {
  onPreempt.delete(id);
  if (current === id) current = null;
};

export const activeOrb = () => current;
