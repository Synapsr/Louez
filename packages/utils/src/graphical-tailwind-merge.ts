// Graphical’s classes for tailwind-merge (text styles as sizes, weights as
// weights, `corner-*` and `edge-*` as corners and strokes), so `cn()` merges
// them like Tailwind’s own. A copy of apps/web/graphical/generated/tailwind-merge.cjs:
// the package keeps no import from an app. It lists Graphical’s class names, not
// theme values, so theme changes leave it as is; copy it again after a
// @graphical/editor update (graphical-adopt).
import type { ConfigExtension } from "tailwind-merge";

export const graphicalTailwindMerge: ConfigExtension<string, string> = {
  extend: {
    theme: {
      spacing: ["zero", "xxs", "xs", "s", "m", "l", "xl", "xxl"],
      text: [
        "body-xxs",
        "body-xs",
        "body-s",
        "body-m",
        "body-l",
        "body-xl",
        "body-xxl",
        "display-xxs",
        "display-xs",
        "display-s",
        "display-m",
        "display-l",
        "display-xl",
        "display-xxl",
      ],
      font: ["body", "display", "data"],
      "font-weight": ["regular", "medium", "heavy"],
      tracking: ["xs", "s", "m", "l", "xl"],
      shadow: ["s", "m", "l"],
    },
    classGroups: {
      corner: [
        {
          corner: ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-t": [
        {
          "corner-t": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-r": [
        {
          "corner-r": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-b": [
        {
          "corner-b": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-l": [
        {
          "corner-l": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-tl": [
        {
          "corner-tl": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-tr": [
        {
          "corner-tr": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-br": [
        {
          "corner-br": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-bl": [
        {
          "corner-bl": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-s": [
        {
          "corner-s": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-e": [
        {
          "corner-e": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-ss": [
        {
          "corner-ss": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-se": [
        {
          "corner-se": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-ee": [
        {
          "corner-ee": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "corner-es": [
        {
          "corner-es": ["zero", "xs", "s", "m", "l", "xl", "full"],
        },
      ],
      "edge-w": [
        {
          edge: ["none", "s", "m", "l"],
        },
      ],
      "edge-w-x": [
        {
          "edge-x": ["none", "s", "m", "l"],
        },
      ],
      "edge-w-y": [
        {
          "edge-y": ["none", "s", "m", "l"],
        },
      ],
      "edge-w-t": [
        {
          "edge-t": ["none", "s", "m", "l"],
        },
      ],
      "edge-w-r": [
        {
          "edge-r": ["none", "s", "m", "l"],
        },
      ],
      "edge-w-b": [
        {
          "edge-b": ["none", "s", "m", "l"],
        },
      ],
      "edge-w-l": [
        {
          "edge-l": ["none", "s", "m", "l"],
        },
      ],
      "edge-w-s": [
        {
          "edge-s": ["none", "s", "m", "l"],
        },
      ],
      "edge-w-e": [
        {
          "edge-e": ["none", "s", "m", "l"],
        },
      ],
    },
    conflictingClassGroups: {
      corner: [
        "corner-s",
        "corner-e",
        "corner-t",
        "corner-r",
        "corner-b",
        "corner-l",
        "corner-ss",
        "corner-se",
        "corner-ee",
        "corner-es",
        "corner-tl",
        "corner-tr",
        "corner-br",
        "corner-bl",
        "rounded",
        "rounded-s",
        "rounded-e",
        "rounded-t",
        "rounded-r",
        "rounded-b",
        "rounded-l",
        "rounded-ss",
        "rounded-se",
        "rounded-ee",
        "rounded-es",
        "rounded-tl",
        "rounded-tr",
        "rounded-br",
        "rounded-bl",
      ],
      rounded: [
        "corner",
        "corner-s",
        "corner-e",
        "corner-t",
        "corner-r",
        "corner-b",
        "corner-l",
        "corner-ss",
        "corner-se",
        "corner-ee",
        "corner-es",
        "corner-tl",
        "corner-tr",
        "corner-br",
        "corner-bl",
      ],
      "corner-t": ["corner-tl", "corner-tr", "rounded-t", "rounded-tl", "rounded-tr"],
      "rounded-t": ["corner-t", "corner-tl", "corner-tr"],
      "corner-r": ["corner-tr", "corner-br", "rounded-r", "rounded-tr", "rounded-br"],
      "rounded-r": ["corner-r", "corner-tr", "corner-br"],
      "corner-b": ["corner-br", "corner-bl", "rounded-b", "rounded-br", "rounded-bl"],
      "rounded-b": ["corner-b", "corner-br", "corner-bl"],
      "corner-l": ["corner-tl", "corner-bl", "rounded-l", "rounded-tl", "rounded-bl"],
      "rounded-l": ["corner-l", "corner-tl", "corner-bl"],
      "corner-tl": ["rounded-tl"],
      "rounded-tl": ["corner-tl"],
      "corner-tr": ["rounded-tr"],
      "rounded-tr": ["corner-tr"],
      "corner-br": ["rounded-br"],
      "rounded-br": ["corner-br"],
      "corner-bl": ["rounded-bl"],
      "rounded-bl": ["corner-bl"],
      "corner-s": ["corner-ss", "corner-es", "rounded-s", "rounded-ss", "rounded-es"],
      "rounded-s": ["corner-s", "corner-ss", "corner-es"],
      "corner-e": ["corner-se", "corner-ee", "rounded-e", "rounded-se", "rounded-ee"],
      "rounded-e": ["corner-e", "corner-se", "corner-ee"],
      "corner-ss": ["rounded-ss"],
      "rounded-ss": ["corner-ss"],
      "corner-se": ["rounded-se"],
      "rounded-se": ["corner-se"],
      "corner-ee": ["rounded-ee"],
      "rounded-ee": ["corner-ee"],
      "corner-es": ["rounded-es"],
      "rounded-es": ["corner-es"],
      "edge-w": [
        "edge-w-x",
        "edge-w-y",
        "edge-w-s",
        "edge-w-e",
        "edge-w-t",
        "edge-w-r",
        "edge-w-b",
        "edge-w-l",
        "border-w",
        "border-w-x",
        "border-w-y",
        "border-w-s",
        "border-w-e",
        "border-w-t",
        "border-w-r",
        "border-w-b",
        "border-w-l",
      ],
      "border-w": [
        "edge-w",
        "edge-w-x",
        "edge-w-y",
        "edge-w-s",
        "edge-w-e",
        "edge-w-t",
        "edge-w-r",
        "edge-w-b",
        "edge-w-l",
      ],
      "edge-w-x": ["edge-w-r", "edge-w-l", "border-w-x", "border-w-r", "border-w-l"],
      "border-w-x": ["edge-w-x", "edge-w-r", "edge-w-l"],
      "edge-w-y": ["edge-w-t", "edge-w-b", "border-w-y", "border-w-t", "border-w-b"],
      "border-w-y": ["edge-w-y", "edge-w-t", "edge-w-b"],
      "edge-w-t": ["border-w-t"],
      "border-w-t": ["edge-w-t"],
      "edge-w-r": ["border-w-r"],
      "border-w-r": ["edge-w-r"],
      "edge-w-b": ["border-w-b"],
      "border-w-b": ["edge-w-b"],
      "edge-w-l": ["border-w-l"],
      "border-w-l": ["edge-w-l"],
      "edge-w-s": ["border-w-s"],
      "border-w-s": ["edge-w-s"],
      "edge-w-e": ["border-w-e"],
      "border-w-e": ["edge-w-e"],
    },
  },
};
