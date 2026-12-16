export type ProductPlaceholderShape = "hills" | "peak" | "dunes";

interface ProductPlaceholderArtProps {
  shape: ProductPlaceholderShape;
  isDark: boolean;
}

/** Each placeholder its own landscape line and sun, so the three cards differ. */
const LANDSCAPES: Record<ProductPlaceholderShape, { line: string; sun: [number, number] }> = {
  hills: { line: "M30 64 L50 44 L62 56 L70 48 L90 64", sun: [78, 32] },
  peak: { line: "M30 64 L44 52 L58 34 L74 54 L80 48 L90 64", sun: [40, 32] },
  dunes: { line: "M30 64 C40 50 48 50 56 58 C64 46 76 46 90 64", sun: [72, 30] },
};

/**
 * Stands in for a product photo in the storefront preview, drawn like the empty
 * states' photos: a landscape line and a sun, in quiet ink on the neutral ground.
 * Neutral on purpose: the store colour goes to the actions, never to the grounds.
 */
export const ProductPlaceholderArt = ({ shape, isDark }: ProductPlaceholderArtProps) => {
  const { line, sun } = LANDSCAPES[shape];
  const ink = isDark ? "rgb(255 255 255 / 0.34)" : "rgb(0 0 0 / 0.3)";
  return (
    <svg aria-hidden viewBox="0 0 120 90" className="size-full">
      <path
        d={line}
        fill="none"
        stroke={ink}
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={sun[0]} cy={sun[1]} r={5} fill={ink} />
    </svg>
  );
};
