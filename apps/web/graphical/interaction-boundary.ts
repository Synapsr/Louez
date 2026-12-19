// The development editor's interaction boundary, without any editor import:
// app-wide capture handlers ask it before cancelling an event, and only the
// development adapter (installed-editor.tsx) registers Graphical's test.

type Interaction = {
  target: EventTarget | null;
  composedPath?: () => EventTarget[];
};
type Boundary = (event: Interaction) => boolean;

let boundary: Boundary | undefined;

/** Whether the event belongs to the Graphical editor (always false in production). */
export function isEditorInteraction(event: Interaction) {
  return boundary?.(event) ?? false;
}

export function registerEditorInteraction(next: Boundary) {
  boundary = next;
  return () => {
    if (boundary === next) boundary = undefined;
  };
}
