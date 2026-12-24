/**
 * A drawn signature as the pad keeps it: strokes of points normalized to the
 * pad (0 to 1 on each axis), never pixels. The pad keeps one aspect ratio
 * whatever the screen, so the strokes redraw at any size, on a resize or a
 * rotation, with the exact proportions they were drawn with, and export to a
 * PNG of one fixed size whatever the device.
 */

export interface SignaturePoint {
  x: number;
  y: number;
}

export type SignatureStroke = readonly SignaturePoint[];

/** The pad's proportions, width over height: those of the exported image. */
export const SIGNATURE_PAD_ASPECT_CLASS = "aspect-[3/1]";

/** The exported image, in pixels: the same on every device. */
export const SIGNATURE_EXPORT_SIZE = { width: 900, height: 300 } as const;

/** The ink, dark on the pad's white as on the PDF's. */
export const SIGNATURE_INK = "#1a1a1a";

/** The pen's width, as a share of the pad's width. */
const STROKE_WIDTH_RATIO = 0.006;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** A pointer's position on the pad, normalized and kept inside it. */
export function normalizePoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): SignaturePoint {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  return {
    x: clamp((clientX - rect.left) / rect.width),
    y: clamp((clientY - rect.top) / rect.height),
  };
}

/** Whether the strokes hold anything drawn. */
export const hasInk = (strokes: readonly SignatureStroke[]): boolean =>
  strokes.some((stroke) => stroke.length > 0);

/** The pen's width on a pad of that width, in that unit. */
export const strokeWidthFor = (width: number): number => Math.max(1, width * STROKE_WIDTH_RATIO);

/** What drawing needs of a 2D context: a canvas's, or a test's. */
export interface SignatureContext {
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  lineWidth: number;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  fillStyle: string | CanvasGradient | CanvasPattern;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  stroke(): void;
  fill(): void;
  clearRect(x: number, y: number, width: number, height: number): void;
}

/**
 * Draws the strokes on a surface of that size, in its units, after clearing
 * it: a stroke of one point is a dot.
 */
export function drawStrokes(
  context: SignatureContext,
  strokes: readonly SignatureStroke[],
  size: { width: number; height: number },
  color: string,
): void {
  const { width, height } = size;
  const lineWidth = strokeWidthFor(width);
  context.clearRect(0, 0, width, height);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = lineWidth;
  context.strokeStyle = color;
  context.fillStyle = color;
  for (const stroke of strokes) {
    const [first, ...rest] = stroke;
    if (!first) continue;
    context.beginPath();
    if (rest.length === 0) {
      context.arc(first.x * width, first.y * height, lineWidth / 2, 0, Math.PI * 2);
      context.fill();
      continue;
    }
    context.moveTo(first.x * width, first.y * height);
    for (const point of rest) context.lineTo(point.x * width, point.y * height);
    context.stroke();
  }
}

/** The strokes as a PNG of one fixed size, drawn on a canvas of its own. */
export const exportStrokes = (strokes: readonly SignatureStroke[]): string | null => {
  const canvas = document.createElement("canvas");
  canvas.width = SIGNATURE_EXPORT_SIZE.width;
  canvas.height = SIGNATURE_EXPORT_SIZE.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  drawStrokes(context, strokes, SIGNATURE_EXPORT_SIZE, SIGNATURE_INK);
  return canvas.toDataURL("image/png");
};
