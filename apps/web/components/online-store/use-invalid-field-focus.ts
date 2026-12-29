"use client";

import { useEffect, useRef, useState } from "react";

import type { OnlineStoreSection } from "./online-store.constants";

const INVALID_CONTROL_SELECTOR = '[aria-invalid="true"]';
const FOCUSABLE_SELECTOR = [
  'input:not([type="hidden"]):not([disabled])',
  "button:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

/** The closed collapsible panels around an element, outermost first. */
const listClosedPanels = (element: Element): HTMLElement[] => {
  const panels: HTMLElement[] = [];
  for (
    let panel = element.closest<HTMLElement>('[data-slot="collapsible-panel"]');
    panel;
    panel = panel.parentElement?.closest<HTMLElement>('[data-slot="collapsible-panel"]') ?? null
  ) {
    if (panel.hidden) panels.unshift(panel);
  }
  return panels;
};

/** The trigger of a collapsible panel: the nearest one around it, outside the panel. */
const getPanelTrigger = (panel: HTMLElement): HTMLElement | null => {
  for (let node = panel.parentElement; node; node = node.parentElement) {
    const trigger = [
      ...node.querySelectorAll<HTMLElement>('[data-slot="collapsible-trigger"]'),
    ].find((candidate) => !panel.contains(candidate));
    if (trigger) return trigger;
  }
  return null;
};

type InvalidControlFocus = "focused" | "opening" | "none";

/**
 * Scrolls the panel alone so the control sits in its middle; unlike
 * `scrollIntoView`, the page and the editor's top bar never move.
 */
const centerInPanel = (panel: HTMLElement, control: HTMLElement) => {
  const panelBox = panel.getBoundingClientRect();
  const controlBox = control.getBoundingClientRect();
  const offset = controlBox.top - panelBox.top - (panelBox.height - controlBox.height) / 2;

  panel.scrollTop = Math.max(0, panel.scrollTop + offset);
};

/**
 * Brings the first invalid control of the editor's scrolling panel into
 * view and focuses it, in the order the merchant reads the fields. A control
 * inside a folded group opens the group first and reports `opening`: it can
 * be focused once the group shows it. `openedTriggers` keeps a group from
 * being toggled twice while it opens. A marked group of controls (a photo
 * grid, a slider) hands the focus to its first control.
 */
export const focusFirstInvalidControl = (
  panel: HTMLElement,
  openedTriggers: Set<HTMLElement> = new Set(),
): InvalidControlFocus => {
  const invalid = panel.querySelector<HTMLElement>(INVALID_CONTROL_SELECTOR);
  if (!invalid) return "none";

  const closedPanels = listClosedPanels(invalid);
  if (closedPanels.length > 0) {
    for (const closedPanel of closedPanels) {
      const trigger = getPanelTrigger(closedPanel);
      if (trigger && !openedTriggers.has(trigger)) {
        openedTriggers.add(trigger);
        trigger.click();
      }
    }
    return "opening";
  }

  const control = invalid.matches(FOCUSABLE_SELECTOR)
    ? invalid
    : (invalid.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ?? invalid);
  centerInPanel(panel, control);
  control.focus({ preventScroll: true });

  return "focused";
};

/**
 * After a refused save, focuses the first invalid field of a section once
 * that section's panel shows it: at once when it is already on screen, or
 * when its route has rendered and its group has opened (fields can mount a
 * moment after the route). Each request focuses once; coming back to the
 * section later leaves the focus alone.
 */
export const useInvalidFieldFocus = (section: OnlineStoreSection) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [request, setRequest] = useState<{ section: OnlineStoreSection } | null>(null);
  const handledRef = useRef<typeof request>(null);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || !request || request.section !== section || handledRef.current === request) {
      return;
    }

    const openedTriggers = new Set<HTMLElement>();
    const focus = () => {
      if (focusFirstInvalidControl(panel, openedTriggers) !== "focused") return false;
      handledRef.current = request;
      return true;
    };
    if (focus()) return;

    const observer = new MutationObserver(() => {
      if (focus()) observer.disconnect();
    });
    observer.observe(panel, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-invalid", "hidden"],
    });

    return () => observer.disconnect();
  }, [request, section]);

  return {
    panelRef,
    focusInvalidField: (target: OnlineStoreSection) => setRequest({ section: target }),
  };
};
