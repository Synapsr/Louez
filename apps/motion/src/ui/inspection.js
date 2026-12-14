// The return inspection on the owner's phone (inspection-wizard.tsx, condition-selector.tsx,
// photo-capture.tsx): one item, its condition, the photos taken with the phone. CSS px.
import { h } from "../lib/dom.js";
import { icon } from "./icons.js";
import { photo } from "./photo.js";

export function inspectionPage(c) {
  const count = h("span.in-cam-count.tnum", "0");
  const addCount = h("span.in-add-count.tnum", "0/10");
  const add = h("div.in-add", h("span.in-add-key", icon("plus", 16)), addCount);
  const shots = c.photos.map((crop) =>
    h(
      "div.in-photo",
      h("div.photo.in-photo-img", {
        class: `photo-ski-pack-sensation`,
        style: { backgroundSize: crop.size, backgroundPosition: crop.pos },
      }),
    ),
  );
  const grid = h("div.in-grid", shots, add);
  const ok = h("span.in-seg.is-selected", icon("circle-check", 14), c.ok);
  const control = h(
    "div.in-control",
    ok,
    h("span.in-seg", icon("hourglass", 14), c.wear),
    h("span.in-seg", icon("triangle-alert", 14), c.damage),
  );
  const el = h(
    "div.in-page",
    h("div.in-head", h("span.in-back", icon("arrow-left", 18)), h("h1.in-title", c.title)),
    h("div.in-sub", h("span.in-chip.mono", c.number), h("span.in-customer", c.customer)),
    h("h2.in-h2", c.items),
    h("p.in-hint", c.hint),
    h(
      "div.in-item",
      h(
        "div.in-item-row",
        photo("ski/pack-sensation", "in-thumb"),
        h("div.in-item-text", h("div.in-item-name", c.product), h("div.in-item-qty", c.quantity)),
      ),
      h("div.in-item-row2", h("span.in-cam", icon("camera", 14), count), control),
      grid,
      h("div.in-notes", c.notes),
    ),
  );
  return { el, shots, add, addCount, count, grid, control };
}
