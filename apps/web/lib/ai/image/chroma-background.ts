import sharp from "sharp";

const ANALYSIS_SIZE = 160;
const NEAR_COLOR_DISTANCE = 110;
const REQUEST_MATCH_DISTANCE = 140;
const MIN_MATCHING_BORDER_RATIO = 0.15;
const MIN_BACKGROUND_RATIO = 0.02;
const MAX_BACKGROUND_RATIO = 0.98;
const MIN_KEY_DISTANCE = 18;
const MAX_KEY_DISTANCE = 72;
const MIN_GLOBAL_KEY_DISTANCE = 36;
const MIN_SPILL_CHANNEL_DELTA = 32;
/**
 * Width, in pixels, of the band around the removed backdrop where alpha is
 * estimated instead of being fully opaque. It covers anti-aliased edges and
 * whole thin parts such as wheel spokes or cables.
 */
const SOFT_EDGE_BAND = 6;
/**
 * Levels applied to the raw coverage estimate: noise in GPT's backdrop below
 * the low point becomes fully transparent, and near-solid pixels above the high
 * point become fully opaque.
 */
const ALPHA_LOW = 0.12;
const ALPHA_HIGH = 0.88;
/** Nearly-solid pixels dominate the color given to translucent edge pixels. */
const FOREGROUND_CONFIDENCE_EXPONENT = 4;

export interface ChromaKeyColor {
  id: "green" | "magenta" | "cyan" | "blue";
  hex: string;
  rgb: readonly [number, number, number];
}

const CHROMA_KEY_COLORS = [
  { id: "green", hex: "#00FF00", rgb: [0, 255, 0] },
  { id: "magenta", hex: "#FF00FF", rgb: [255, 0, 255] },
  { id: "cyan", hex: "#00FFFF", rgb: [0, 255, 255] },
  { id: "blue", hex: "#0040FF", rgb: [0, 64, 255] },
] as const satisfies readonly ChromaKeyColor[];

export class ChromaBackgroundError extends Error {
  constructor(readonly code: "background_not_uniform" | "implausible_mask") {
    super(code);
    this.name = "ChromaBackgroundError";
  }
}

const colorDistanceSquared = (
  red: number,
  green: number,
  blue: number,
  target: readonly [number, number, number],
) => {
  const redDelta = red - target[0];
  const greenDelta = green - target[1];
  const blueDelta = blue - target[2];
  return redDelta * redDelta + greenDelta * greenDelta + blueDelta * blueDelta;
};

/**
 * Pick a saturated backdrop that is both rare in and far from the source.
 * The palette is deliberately finite so the prompt can name an exact color.
 */
export const selectChromaKeyColor = async (input: Buffer): Promise<ChromaKeyColor> => {
  const { data, info } = await sharp(input)
    .rotate()
    .resize({
      width: ANALYSIS_SIZE,
      height: ANALYSIS_SIZE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixelCount = info.width * info.height;
  if (pixelCount === 0) throw new ChromaBackgroundError("implausible_mask");

  let selected: ChromaKeyColor = CHROMA_KEY_COLORS[0];
  let selectedScore = Number.NEGATIVE_INFINITY;
  const nearDistanceSquared = NEAR_COLOR_DISTANCE * NEAR_COLOR_DISTANCE;
  const maxDistanceSquared = 3 * 255 * 255;

  for (const candidate of CHROMA_KEY_COLORS) {
    let nearPixels = 0;
    let totalDistance = 0;

    for (let offset = 0; offset < data.length; offset += info.channels) {
      const distance = colorDistanceSquared(
        data[offset],
        data[offset + 1],
        data[offset + 2],
        candidate.rgb,
      );
      if (distance <= nearDistanceSquared) nearPixels += 1;
      totalDistance += distance;
    }

    const nearRatio = nearPixels / pixelCount;
    const meanDistance = totalDistance / pixelCount;
    // Similar pixels are riskier than a merely modest mean distance: penalize
    // them strongly so a product accent cannot become its own background key.
    const score = meanDistance - nearRatio * maxDistanceSquared * 4;
    if (score > selectedScore) {
      selected = candidate;
      selectedScore = score;
    }
  }

  return selected;
};

const median = (values: number[]) => {
  values.sort((left, right) => left - right);
  return values[Math.floor(values.length / 2)] ?? 0;
};

const percentile = (values: number[], ratio: number) => {
  values.sort((left, right) => left - right);
  return values[Math.min(values.length - 1, Math.floor(values.length * ratio))] ?? 0;
};

interface ChromaSpillModel {
  deltas: readonly number[];
  referenceChannels: readonly number[];
  spillChannels: readonly number[];
}

const createChromaSpillModel = (
  actualBackground: readonly [number, number, number],
): ChromaSpillModel => {
  const minimumBackgroundChannel = Math.min(...actualBackground);
  const spillChannels = [0, 1, 2].filter(
    (channel) => actualBackground[channel] - minimumBackgroundChannel >= MIN_SPILL_CHANNEL_DELTA,
  );
  const referenceChannels = [0, 1, 2].filter((channel) => !spillChannels.includes(channel));
  return {
    deltas: actualBackground.map((channel) => channel - minimumBackgroundChannel),
    referenceChannels,
    spillChannels,
  };
};

const hasSpillModel = (model: ChromaSpillModel) =>
  model.spillChannels.length > 0 && model.referenceChannels.length > 0;

/**
 * Reconstruct a neutral foreground pixel blended with the chroma backdrop, in
 * place. Subtract only the chromatic component shared by every saturated key
 * channel, so a red product remains red against a magenta key, for example.
 */
const suppressChromaSpill = (color: Float32Array, model: ChromaSpillModel) => {
  if (!hasSpillModel(model)) return;

  let reference = 0;
  for (const channel of model.referenceChannels) {
    reference = Math.max(reference, color[channel]);
  }
  let spillFactor = Number.POSITIVE_INFINITY;

  for (const channel of model.spillChannels) {
    const backgroundDelta = model.deltas[channel];
    const pixelDelta = color[channel] - reference;
    spillFactor = Math.min(spillFactor, pixelDelta / backgroundDelta);
  }

  if (!Number.isFinite(spillFactor) || spillFactor <= 0) return;

  for (const channel of model.spillChannels) {
    color[channel] = Math.max(0, color[channel] - spillFactor * model.deltas[channel]);
  }
};

/**
 * How strongly a color leans toward the key: the smallest excess of a key
 * channel over the strongest other channel. The backdrop scores high, a
 * neutral or off-key product color scores zero or below.
 */
const keyExcess = (red: number, green: number, blue: number, model: ChromaSpillModel) => {
  const color = [red, green, blue];
  let reference = 0;
  for (const channel of model.referenceChannels) reference = Math.max(reference, color[channel]);
  let excess = Number.POSITIVE_INFINITY;
  for (const channel of model.spillChannels) excess = Math.min(excess, color[channel] - reference);
  return excess;
};

/**
 * Fill every pixel of a 3-channel field from weighted samples (pull-push):
 * average the samples down a pyramid, then blend coarser estimates back into
 * pixels that carry little or no weight. Samples with weight 1 keep their value.
 * Fills `values` (and saturates `weights`) in place, and returns `values`.
 */
const pullPushFill = (
  values: Float32Array,
  weights: Float32Array,
  width: number,
  height: number,
): Float32Array => {
  const levels = [{ values, weights, width, height }];
  while (levels[levels.length - 1].width > 1 || levels[levels.length - 1].height > 1) {
    const fine = levels[levels.length - 1];
    const coarseWidth = Math.ceil(fine.width / 2);
    const coarseHeight = Math.ceil(fine.height / 2);
    const coarseValues = new Float32Array(coarseWidth * coarseHeight * 3);
    const coarseWeights = new Float32Array(coarseWidth * coarseHeight);
    for (let y = 0; y < fine.height; y += 1) {
      for (let x = 0; x < fine.width; x += 1) {
        const fineIndex = y * fine.width + x;
        const weight = fine.weights[fineIndex];
        if (weight <= 0) continue;
        const coarseIndex = (y >> 1) * coarseWidth + (x >> 1);
        coarseWeights[coarseIndex] += weight;
        for (let channel = 0; channel < 3; channel += 1) {
          coarseValues[coarseIndex * 3 + channel] += weight * fine.values[fineIndex * 3 + channel];
        }
      }
    }
    for (let index = 0; index < coarseWeights.length; index += 1) {
      const weight = coarseWeights[index];
      if (weight <= 0) continue;
      for (let channel = 0; channel < 3; channel += 1) coarseValues[index * 3 + channel] /= weight;
      coarseWeights[index] = Math.min(1, weight);
    }
    levels.push({
      values: coarseValues,
      weights: coarseWeights,
      width: coarseWidth,
      height: coarseHeight,
    });
  }

  for (let level = levels.length - 2; level >= 0; level -= 1) {
    const fine = levels[level];
    const coarse = levels[level + 1];
    for (let y = 0; y < fine.height; y += 1) {
      const coarseY = Math.min(coarse.height - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const y0 = Math.floor(coarseY);
      const y1 = Math.min(coarse.height - 1, y0 + 1);
      const fy = coarseY - y0;
      for (let x = 0; x < fine.width; x += 1) {
        const index = y * fine.width + x;
        const weight = Math.min(1, fine.weights[index]);
        if (weight >= 1) continue;
        const coarseX = Math.min(coarse.width - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
        const x0 = Math.floor(coarseX);
        const x1 = Math.min(coarse.width - 1, x0 + 1);
        const fx = coarseX - x0;
        for (let channel = 0; channel < 3; channel += 1) {
          const sample =
            (1 - fx) * (1 - fy) * coarse.values[(y0 * coarse.width + x0) * 3 + channel] +
            fx * (1 - fy) * coarse.values[(y0 * coarse.width + x1) * 3 + channel] +
            (1 - fx) * fy * coarse.values[(y1 * coarse.width + x0) * 3 + channel] +
            fx * fy * coarse.values[(y1 * coarse.width + x1) * 3 + channel];
          fine.values[index * 3 + channel] =
            weight * fine.values[index * 3 + channel] + (1 - weight) * sample;
        }
        fine.weights[index] = 1;
      }
    }
  }

  return levels[0].values;
};

/**
 * Remove the backdrop connected to the canvas edges, plus only the strongest
 * chroma matches elsewhere. The latter catches enclosed background pockets
 * (for example below a handle) without globally keying softer product colors.
 * Pixels near that backdrop get a partial alpha and a color borrowed from the
 * solid product next to them, so thin parts keep their real width without a
 * colored outline.
 */
export const removeChromaBackground = async (
  input: Buffer,
  requestedColor: ChromaKeyColor,
): Promise<Buffer> => {
  const { data, info } = await sharp(input)
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const pixelCount = width * height;
  if (pixelCount === 0) throw new ChromaBackgroundError("implausible_mask");

  const borderIndexes: number[] = [];
  for (let x = 0; x < width; x += 1) {
    borderIndexes.push(x, (height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y += 1) {
    borderIndexes.push(y * width, y * width + width - 1);
  }

  const requestedMatchSquared = REQUEST_MATCH_DISTANCE * REQUEST_MATCH_DISTANCE;
  const matchingBorderIndexes = borderIndexes.filter((pixelIndex) => {
    const offset = pixelIndex * channels;
    return (
      colorDistanceSquared(data[offset], data[offset + 1], data[offset + 2], requestedColor.rgb) <=
      requestedMatchSquared
    );
  });
  if (matchingBorderIndexes.length / borderIndexes.length < MIN_MATCHING_BORDER_RATIO) {
    throw new ChromaBackgroundError("background_not_uniform");
  }

  const reds: number[] = [];
  const greens: number[] = [];
  const blues: number[] = [];
  for (const pixelIndex of matchingBorderIndexes) {
    const offset = pixelIndex * channels;
    reds.push(data[offset]);
    greens.push(data[offset + 1]);
    blues.push(data[offset + 2]);
  }
  const actualBackground = [median(reds), median(greens), median(blues)] as const;
  const matchingDistances = matchingBorderIndexes.map((pixelIndex) => {
    const offset = pixelIndex * channels;
    return Math.sqrt(
      colorDistanceSquared(data[offset], data[offset + 1], data[offset + 2], actualBackground),
    );
  });
  const keyDistance = Math.min(
    MAX_KEY_DISTANCE,
    Math.max(MIN_KEY_DISTANCE, percentile(matchingDistances, 0.9) + 10),
  );
  const keyDistanceSquared = keyDistance * keyDistance;

  const backgroundMask = new Uint8Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  let queueStart = 0;
  let queueEnd = 0;
  const enqueueIfBackground = (pixelIndex: number) => {
    if (backgroundMask[pixelIndex] === 1) return;
    const offset = pixelIndex * channels;
    if (
      colorDistanceSquared(data[offset], data[offset + 1], data[offset + 2], actualBackground) >
      keyDistanceSquared
    ) {
      return;
    }
    backgroundMask[pixelIndex] = 1;
    queue[queueEnd] = pixelIndex;
    queueEnd += 1;
  };

  for (const pixelIndex of borderIndexes) enqueueIfBackground(pixelIndex);

  while (queueStart < queueEnd) {
    const pixelIndex = queue[queueStart];
    queueStart += 1;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    if (x > 0) enqueueIfBackground(pixelIndex - 1);
    if (x < width - 1) enqueueIfBackground(pixelIndex + 1);
    if (y > 0) enqueueIfBackground(pixelIndex - width);
    if (y < height - 1) enqueueIfBackground(pixelIndex + width);
  }

  // A flood fill cannot reach backdrop visible through a closed product shape.
  // The requested key was selected because it is rare in the source, so exact
  // and near-exact matches are safe to remove globally with a stricter limit.
  const globalKeyDistance = Math.max(MIN_GLOBAL_KEY_DISTANCE, keyDistance);
  const globalKeyDistanceSquared = globalKeyDistance * globalKeyDistance;
  let backgroundPixelCount = queueEnd;
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (backgroundMask[pixelIndex] === 1) continue;
    const offset = pixelIndex * channels;
    if (
      colorDistanceSquared(data[offset], data[offset + 1], data[offset + 2], actualBackground) >
      globalKeyDistanceSquared
    ) {
      continue;
    }
    backgroundMask[pixelIndex] = 1;
    backgroundPixelCount += 1;
  }

  const backgroundRatio = backgroundPixelCount / pixelCount;
  if (backgroundRatio < MIN_BACKGROUND_RATIO || backgroundRatio > MAX_BACKGROUND_RATIO) {
    throw new ChromaBackgroundError("implausible_mask");
  }

  const spillModel = createChromaSpillModel(actualBackground);

  // GPT's backdrop is not perfectly flat (its key channel drifts by tens of
  // levels), so estimate, under every pixel, the backdrop color around it.
  const backgroundSamples = new Float32Array(pixelCount * 3);
  const backgroundWeights = new Float32Array(pixelCount);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (backgroundMask[pixelIndex] !== 1) continue;
    const offset = pixelIndex * channels;
    backgroundWeights[pixelIndex] = 1;
    for (let channel = 0; channel < 3; channel += 1) {
      backgroundSamples[pixelIndex * 3 + channel] = data[offset + channel];
    }
  }
  const localBackground = pullPushFill(backgroundSamples, backgroundWeights, width, height);

  // Distance in pixels from the removed backdrop, up to the soft edge band.
  const edgeDistance = new Uint8Array(pixelCount).fill(SOFT_EDGE_BAND + 1);
  queueStart = 0;
  queueEnd = 0;
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (backgroundMask[pixelIndex] !== 1) continue;
    edgeDistance[pixelIndex] = 0;
    queue[queueEnd] = pixelIndex;
    queueEnd += 1;
  }
  const visitEdge = (pixelIndex: number, distance: number) => {
    if (edgeDistance[pixelIndex] <= distance) return;
    edgeDistance[pixelIndex] = distance;
    queue[queueEnd] = pixelIndex;
    queueEnd += 1;
  };
  while (queueStart < queueEnd) {
    const pixelIndex = queue[queueStart];
    queueStart += 1;
    const distance = edgeDistance[pixelIndex] + 1;
    if (distance > SOFT_EDGE_BAND) continue;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    if (x > 0) visitEdge(pixelIndex - 1, distance);
    if (x < width - 1) visitEdge(pixelIndex + 1, distance);
    if (y > 0) visitEdge(pixelIndex - width, distance);
    if (y < height - 1) visitEdge(pixelIndex + width, distance);
  }

  // Coverage of each edge pixel, read from how far it leans toward its local
  // backdrop (color-difference keying). Thin parts such as spokes are mostly
  // mixed pixels: a binary mask would keep them opaque, thick and outlined.
  const alpha = new Float32Array(pixelCount);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (backgroundMask[pixelIndex] === 1) continue;
    if (edgeDistance[pixelIndex] > SOFT_EDGE_BAND || !hasSpillModel(spillModel)) {
      alpha[pixelIndex] = 1;
      continue;
    }
    const offset = pixelIndex * channels;
    const pixelExcess = keyExcess(data[offset], data[offset + 1], data[offset + 2], spillModel);
    const backgroundExcess = keyExcess(
      localBackground[pixelIndex * 3],
      localBackground[pixelIndex * 3 + 1],
      localBackground[pixelIndex * 3 + 2],
      spillModel,
    );
    const coverage = 1 - Math.max(0, pixelExcess) / Math.max(1, backgroundExcess);
    alpha[pixelIndex] = Math.min(1, Math.max(0, (coverage - ALPHA_LOW) / (ALPHA_HIGH - ALPHA_LOW)));
  }

  // The key color is selected because it is absent from the source product.
  // GPT can nevertheless cast it onto reflective internal details, so remove
  // that directional color spill across the complete foreground. Edge pixels
  // then take their color from the nearly-solid product pixels around them:
  // GPT's anti-aliasing is not a physical blend with the backdrop, so
  // unmixing it would invent yellow, cyan or purple fringes.
  const foregroundSamples = new Float32Array(pixelCount * 3);
  const foregroundWeights = new Float32Array(pixelCount);
  const color = new Float32Array(3);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (alpha[pixelIndex] <= 0) continue;
    const offset = pixelIndex * channels;
    color[0] = data[offset];
    color[1] = data[offset + 1];
    color[2] = data[offset + 2];
    suppressChromaSpill(color, spillModel);
    foregroundSamples.set(color, pixelIndex * 3);
    foregroundWeights[pixelIndex] = alpha[pixelIndex] ** FOREGROUND_CONFIDENCE_EXPONENT;
  }
  const despilled = Float32Array.from(foregroundSamples);
  const foreground = pullPushFill(foregroundSamples, foregroundWeights, width, height);

  const output = Buffer.alloc(pixelCount * 4);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const coverage = alpha[pixelIndex];
    if (coverage <= 0) continue;
    const source = edgeDistance[pixelIndex] > SOFT_EDGE_BAND ? despilled : foreground;
    const offset = pixelIndex * 4;
    for (let channel = 0; channel < 3; channel += 1) {
      output[offset + channel] = Math.round(
        Math.min(255, Math.max(0, source[pixelIndex * 3 + channel])),
      );
    }
    output[offset + 3] = Math.round(coverage * 255);
  }

  return sharp(output, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
};
