/** One SVG element of a line icon: its tag and its geometry attributes. */
export interface IconShape {
  readonly tag: "path" | "line" | "rect" | "circle" | "ellipse" | "polyline" | "polygon";
  readonly attrs: Readonly<Record<string, string>>;
}
