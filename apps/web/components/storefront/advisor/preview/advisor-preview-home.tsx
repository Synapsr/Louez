"use client";

interface AdvisorPreviewHomeProps {
  storeName: string;
}

const PRODUCT_SLOTS = ["a", "b", "c", "d"] as const;

/** The storefront home in outline: hero with the store name, then products. */
export const AdvisorPreviewHome = ({ storeName }: AdvisorPreviewHomeProps) => (
  <div className="flex flex-col gap-xl p-l">
    <div className="flex flex-col items-center gap-l corner-l bg-muted px-xl py-xxl">
      <p className="max-w-full truncate text-body-l font-heavy">{storeName}</p>
      <div className="grid w-full grid-cols-2 gap-m">
        <span className="h-8 corner-m edge-s bg-background" />
        <span className="h-8 corner-m edge-s bg-background" />
      </div>
      <span className="h-8 w-full corner-m bg-primary/80" />
    </div>
    <div className="grid grid-cols-2 gap-l">
      {PRODUCT_SLOTS.map((slot) => (
        <div key={slot} className="flex flex-col gap-s">
          <span className="aspect-[4/3] corner-m bg-muted" />
          <span className="h-2.5 w-3/4 corner-full bg-muted" />
          <span className="h-2.5 w-1/3 corner-full bg-muted" />
        </div>
      ))}
    </div>
  </div>
);
