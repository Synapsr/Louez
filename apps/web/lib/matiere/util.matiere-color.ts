/** A colour in Oklab: lightness, then the green–red and blue–yellow axes. */
type Oklab = readonly [number, number, number];

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (c: number) =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055;

const hexToSrgb = (hex: string): [number, number, number] => {
  let digits = hex.replace("#", "").trim();
  if (digits.length === 3) {
    digits = [...digits].map((digit) => digit + digit).join("");
  }
  const value = Number.parseInt(digits, 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
};

const srgbToHex = (rgb: readonly number[]) =>
  `#${rgb
    .map((c) =>
      Math.round(Math.min(1, Math.max(0, c)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

const linearToOklab = ([r, g, b]: readonly number[]): Oklab => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

const oklabToLinear = ([L, a, b]: Oklab) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
};

/** A hex colour (`#5a3fcf` or `#53c`) in Oklab. */
export const hexToOklab = (hex: string): Oklab => linearToOklab(hexToSrgb(hex).map(srgbToLinear));

/**
 * The palette's colours averaged in Oklab by their weights, as hex: the flat colour a matter
 * shows under its poster, before the poster loads.
 */
export const fallbackColor = (palette: readonly string[], weights?: readonly number[]) => {
  const weightOf = (index: number) => weights?.[index] ?? 1;
  const total = palette.reduce((sum, _, index) => sum + weightOf(index), 0);
  const mean = palette
    .map(hexToOklab)
    .reduce<Oklab>(
      (sum, lab, index) => [
        sum[0] + (lab[0] * weightOf(index)) / total,
        sum[1] + (lab[1] * weightOf(index)) / total,
        sum[2] + (lab[2] * weightOf(index)) / total,
      ],
      [0, 0, 0],
    );
  return srgbToHex(oklabToLinear(mean).map(linearToSrgb));
};
