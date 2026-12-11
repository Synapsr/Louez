import { TokenValue } from "./token-value";

/** Tokens that are not colors, read live, on the card surface. */
export const TokenValues = ({ tokens }: { tokens: readonly string[] }) => (
  <div className="bg-card shadow-card grid gap-l corner-l p-xl sm:grid-cols-2 xl:grid-cols-3">
    {tokens.map((token) => (
      <TokenValue key={token} token={token} />
    ))}
  </div>
);
