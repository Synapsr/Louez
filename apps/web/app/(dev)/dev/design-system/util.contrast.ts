// WCAG contrast of colours as the browser resolved them: each layer is painted on a 1 px
// canvas, so a translucent wash is composited over its ground exactly as on screen, whatever
// the notation (oklch, color-mix, color(srgb …)).

let canvas: HTMLCanvasElement | null = null;

const paint = (layers: readonly string[]): readonly [number, number, number] => {
  canvas ??= document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [0, 0, 0];
  context.clearRect(0, 0, 1, 1);
  for (const layer of layers) {
    // An unparsable colour leaves the previous fill: reset to nothing first.
    context.fillStyle = "transparent";
    context.fillStyle = layer;
    context.fillRect(0, 0, 1, 1);
  }
  const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
  return [red, green, blue];
};

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = ([red, green, blue]: readonly [number, number, number]) =>
  0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);

/** The contrast of `top` laid over `ground` (its layers bottom first, on white). */
export const measureContrast = (top: string, ground: readonly string[]): number => {
  const below = paint(["#ffffff", ...ground]);
  const above = paint(["#ffffff", ...ground, top]);
  const [lighter, darker] = [luminance(below), luminance(above)].sort((a, b) => b - a);
  return (lighter! + 0.05) / (darker! + 0.05);
};
