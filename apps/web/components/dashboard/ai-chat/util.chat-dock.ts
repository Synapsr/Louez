/** What the dock's panel reads of a key pressed inside it (React's tree, portals included). */
interface PanelKeyEvent {
  key: string;
  defaultPrevented: boolean;
  target: EventTarget | null;
  currentTarget: Element;
}

/**
 * Whether Escape closes the copilot's panel: pressed in the panel itself,
 * and not claimed by a menu or tooltip inside it. React bubbles a key through
 * portals: Escape in anything the panel renders elsewhere in the page reaches
 * its handler too. A Base UI dialog (a report of an answer) keeps its own
 * Escape already; whatever else is portaled is not the panel's either.
 */
export const closesChatPanel = (event: PanelKeyEvent): boolean =>
  event.key === "Escape" &&
  !event.defaultPrevented &&
  event.target instanceof Node &&
  event.currentTarget.contains(event.target);
