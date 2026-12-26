/** How far a point is from an element's box: 0 anywhere inside it. */
const distanceToBox = (element: Element, x: number, y: number) => {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  return Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
};

/** The element whose box is the closest to a point of the viewport. */
export const nearestElement = <T extends Element>(
  elements: Iterable<T>,
  x: number,
  y: number,
): T | null => {
  let nearest: T | null = null;
  let shortest = Infinity;
  for (const element of elements) {
    const distance = distanceToBox(element, x, y);
    if (distance < shortest) {
      nearest = element;
      shortest = distance;
    }
  }
  return nearest;
};
