/** How far a point is from a box: 0 anywhere inside it. */
const distanceToBox = ({ left, right, top, bottom }: DOMRect, x: number, y: number) =>
  Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));

/**
 * The element whose box is the closest to a point of the viewport. Between
 * equals, `preferred` wins, then the first. An element that takes no place
 * (`display: none`) is never the closest; an invisible one keeps its place.
 */
export const nearestElement = <T extends Element>(
  elements: Iterable<T>,
  { x, y, preferred }: { x: number; y: number; preferred?: Element | null },
): T | null => {
  let nearest: T | null = null;
  let shortest = Infinity;
  for (const element of elements) {
    const box = element.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) continue;
    const distance = distanceToBox(box, x, y);
    if (distance < shortest || (distance === shortest && element === preferred)) {
      nearest = element;
      shortest = distance;
    }
  }
  return nearest;
};
