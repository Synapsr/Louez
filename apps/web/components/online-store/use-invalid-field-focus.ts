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

type InvalidControlFocus =
  | { status: "focused"; control: HTMLElement }
  | { status: "opening" }
  | { status: "none" };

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
 * be focused once the group shows it. `openedGroups` collects the groups
 * opened this way, so none is toggled twice while it opens. A marked group
 * of controls (a photo grid, a slider) hands the focus to its first control.
 */
export const focusFirstInvalidControl = (
  panel: HTMLElement,
  openedGroups: Set<HTMLElement> = new Set(),
): InvalidControlFocus => {
  const invalid = panel.querySelector<HTMLElement>(INVALID_CONTROL_SELECTOR);
  if (!invalid) return { status: "none" };

  const closedGroups = listClosedPanels(invalid);
  if (closedGroups.length > 0) {
    for (const group of closedGroups) {
      if (openedGroups.has(group)) continue;
      openedGroups.add(group);
      getPanelTrigger(group)?.click();
    }
    return { status: "opening" };
  }

  const control = invalid.matches(FOCUSABLE_SELECTOR)
    ? invalid
    : (invalid.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ?? invalid);
  centerInPanel(panel, control);
  control.focus({ preventScroll: true });

  return { status: "focused", control };
};

const USER_SCROLL_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Groups opened to reach a control grow from nothing: the control is
 * centred again once each has its full height, unless the merchant has
 * moved the panel meanwhile. Returns what stops it.
 */
const recenterWhenGroupsOpen = (
  panel: HTMLElement,
  control: HTMLElement,
  openedGroups: Set<HTMLElement>,
) => {
  const growing = new Set(openedGroups);
  if (growing.size === 0) return () => {};

  const stop = () => {
    panel.removeEventListener("transitionend", recenter);
    for (const type of USER_SCROLL_EVENTS) panel.removeEventListener(type, stop);
  };
  function recenter(event: Event) {
    const group = [...growing].find((candidate) => candidate === event.target);
    if (!group) return;
    growing.delete(group);
    centerInPanel(panel, control);
    if (growing.size === 0) stop();
  }

  panel.addEventListener("transitionend", recenter);
  for (const type of USER_SCROLL_EVENTS) panel.addEventListener(type, stop);
  return stop;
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

    const openedGroups = new Set<HTMLElement>();
    let stopRecentering = () => {};
    const focus = () => {
      const result = focusFirstInvalidControl(panel, openedGroups);
      if (result.status !== "focused") return false;
      handledRef.current = request;
      stopRecentering = recenterWhenGroupsOpen(panel, result.control, openedGroups);
      return true;
    };

    const observer = new MutationObserver(() => {
      if (focus()) observer.disconnect();
    });
    if (!focus()) {
      observer.observe(panel, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["aria-invalid", "hidden"],
      });
    }

    return () => {
      observer.disconnect();
      stopRecentering();
    };
  }, [request, section]);

  return {
    panelRef,
    focusInvalidField: (target: OnlineStoreSection) => setRequest({ section: target }),
  };
};
