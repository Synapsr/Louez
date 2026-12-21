/**
 * Lucide icons (https://lucide.dev, v0.562.0) the dashboard uses in the same
 * places, as shapes for line-icon.tsx (24 × 24, stroke 2).
 *
 * ISC License. Copyright (c) for portions of Lucide are held by Cole Bemis
 * 2013-2023 as part of Feather (MIT). All other copyright (c) for Lucide are
 * held by Lucide Contributors 2025. Permission to use, copy, modify, and/or
 * distribute this software for any purpose with or without fee is hereby
 * granted, provided that the above copyright notice and this permission
 * notice appear in all copies. THE SOFTWARE IS PROVIDED "AS IS" AND THE
 * AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE.
 */
import type { IconShape } from "./icon-shape";

const path = (d: string): IconShape => ({ tag: "path", attrs: { d } });
const line = (x1: string, y1: string, x2: string, y2: string): IconShape => ({
  tag: "line",
  attrs: { x1, y1, x2, y2 },
});
const circle = (cx: string, cy: string, r: string): IconShape => ({
  tag: "circle",
  attrs: { cx, cy, r },
});

export const LUCIDE_ICONS = {
  plus: [path("M5 12h14"), path("M12 5v14")],
  packagePlus: [
    path("M16 16h6"),
    path("M19 13v6"),
    path(
      "M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14",
    ),
    path("m7.5 4.27 9 5.15"),
    { tag: "polyline", attrs: { points: "3.29 7 12 12 20.71 7" } },
    line("12", "22", "12", "12"),
  ],
  userPlus: [
    path("M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"),
    circle("9", "7", "4"),
    line("19", "8", "19", "14"),
    line("22", "11", "16", "11"),
  ],
  share: [
    circle("18", "5", "3"),
    circle("6", "12", "3"),
    circle("18", "19", "3"),
    line("8.59", "13.51", "15.42", "17.49"),
    line("15.41", "6.51", "8.59", "10.49"),
  ],
  close: [path("M18 6 6 18"), path("m6 6 12 12")],
  wifiOff: [
    path("M12 20h.01"),
    path("M8.5 16.429a5 5 0 0 1 7 0"),
    path("M5 12.859a10 10 0 0 1 5.17-2.69"),
    path("M19 12.859a10 10 0 0 0-2.007-1.523"),
    path("M2 8.82a15 15 0 0 1 4.177-2.643"),
    path("M22 8.82a15 15 0 0 0-11.288-3.764"),
    path("m2 2 20 20"),
  ],
  alert: [
    path("m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"),
    path("M12 9v4"),
    path("M12 17h.01"),
  ],
} as const satisfies Record<string, readonly IconShape[]>;
