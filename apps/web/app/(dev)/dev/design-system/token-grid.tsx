import { TokenSwatch } from "./token-swatch";

/** Color tokens in a responsive grid. */
export const TokenGrid = ({ tokens }: { tokens: readonly string[] }) => (
  <div className="grid gap-x-xl gap-y-l sm:grid-cols-2 xl:grid-cols-3">
    {tokens.map((token) => (
      <TokenSwatch key={token} token={token} />
    ))}
  </div>
);
