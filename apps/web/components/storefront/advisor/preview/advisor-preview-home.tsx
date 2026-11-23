"use client";

interface AdvisorPreviewHomeProps {
  storeName: string;
}

const PRODUCT_SLOTS = ["a", "b", "c", "d"] as const;

/** The storefront home in outline: hero with the store name, then products. */
export const AdvisorPreviewHome = ({ storeName }: AdvisorPreviewHomeProps) => (
  <div className="flex flex-col gap-4 p-3">
    <div className="flex flex-col items-center gap-2.5 rounded-xl bg-muted/60 px-4 py-5">
      <p className="max-w-full truncate text-lg font-bold">{storeName}</p>
      <div className="grid w-full grid-cols-2 gap-2">
        <span className="h-8 rounded-lg border bg-background" />
        <span className="h-8 rounded-lg border bg-background" />
      </div>
      <span className="h-8 w-full rounded-lg bg-primary/80" />
    </div>
    <div className="grid grid-cols-2 gap-3">
      {PRODUCT_SLOTS.map((slot) => (
        <div key={slot} className="flex flex-col gap-1.5">
          <span className="aspect-[4/3] rounded-lg bg-muted" />
          <span className="h-2.5 w-3/4 rounded-full bg-muted" />
          <span className="h-2.5 w-1/3 rounded-full bg-muted" />
        </div>
      ))}
    </div>
  </div>
);
