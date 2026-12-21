// Containers the films show the product in: a terminal, a browser window, a phone.
import { h } from "../lib/dom.js";
import { icon } from "./icons.js";

/**
 * A terminal window (night surfaces, Geist Mono). `title` sits centred in the bar. Returns the
 * window, its body and `line()` to add a line (prompt + command, or output).
 */
export function terminal({ title = "~/Louez", width = 960, height = 540, prompt = "~ $" } = {}) {
  const body = h("div.term-body.mono");
  const el = h(
    "div.term",
    { style: { width, height } },
    h(
      "div.term-bar",
      h("span.term-dots", h("i"), h("i"), h("i")),
      h("span.term-title.mono", title),
    ),
    body,
  );
  const line = ({ cmd, out, promptText = prompt, className = "" } = {}) => {
    const text = h("span.term-text");
    const caret = h("span.term-caret");
    const row = h(
      "div.term-line",
      { class: className },
      cmd != null ? h("span.term-prompt", promptText) : null,
      text,
      caret,
    );
    if (out != null) text.textContent = out;
    body.append(row);
    return { row, text, caret, full: cmd ?? out ?? "" };
  };
  return { el, body, line };
}

/** A browser window: a calm bar with the address in a pill. */
export function browser(url, { width = 1280, height = 800, dark = false } = {}) {
  const view = h("div.browser-view");
  const address = h("span.browser-url", icon("lock", 12), h("span.browser-url-text", url));
  const el = h(
    "div.browser",
    { class: dark ? "dark" : "", style: { width, height } },
    h("div.browser-bar", h("span.term-dots", h("i"), h("i"), h("i")), address),
    view,
  );
  return { el, view, address };
}

/** A phone: rounded black body, the screen inside (390 × 844 CSS px, scaled by the scene). */
export function phone({ width = 390, height = 844 } = {}) {
  const screen = h("div.phone-screen", { style: { width, height } });
  const el = h("div.phone", screen, h("div.phone-island"));
  return { el, screen };
}
