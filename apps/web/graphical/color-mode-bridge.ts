// The app's color mode as the development editor sees it, without any editor
// import: next-themes owns the mode in each back-office area, its source
// (color-mode-source.tsx) publishes it here, and only the development adapter
// (installed-editor.tsx) reads it, so the editor's mode switch goes through
// the provider instead of writing the class behind its back.

export type ColorMode = "light" | "dark";

type ColorModeSource = {
  mode: ColorMode;
  setMode: (mode: ColorMode) => void;
};

let source: ColorModeSource | undefined;
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) listener();
};

export function publishColorMode(next: ColorModeSource) {
  source = next;
  notify();
  return () => {
    if (source !== next) return;
    source = undefined;
    notify();
  };
}

export function subscribeColorMode(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The provider's mode and setter, or undefined where no provider owns it (the editor follows the class). */
export function readColorMode() {
  return source;
}
