"use client";

import { useTranslations } from "next-intl";

import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";


import type { HomeReservation } from "./home-types";
import { ProductPhoto } from "./product-photo";

/** Rows the hover list shows before it sums up the rest. */
const LIST_MAX = 6;

interface ProductSummaryProps {
  items: HomeReservation["items"];
}

/**
 * A reservation's products in a few words: the first one, then "+ N more",
 * whose hover lists them all — photo, name and quantity, as the owner will
 * gather them.
 */
export const ProductSummary = ({ items }: ProductSummaryProps) => {
  const t = useTranslations("dashboard.home.today.agenda");
  const named = items.filter((item) => item.product?.name);
  const [first, ...rest] = named;
  if (!first) return null;

  const totalQuantity = named.reduce((sum, item) => sum + (item.quantity ?? 1), 0);
  const listed = named.slice(0, LIST_MAX);
  const hidden = named.length - listed.length;

  return (
    <>
      {/* On a narrow row the name gives way first; "+ N more" is cut only
          once the name is gone, so it never runs under the photos. */}
      <span className="min-w-0 grow basis-0 max-w-max truncate">{first.product?.name}</span>
      {rest.length > 0 && (
        <Tooltip>
          <TooltipTrigger
            render={
              <span className="text-muted-foreground hover:text-foreground min-w-0 cursor-default truncate underline decoration-dotted underline-offset-2" />
            }
          >
            {t("moreProducts", { count: rest.length })}
          </TooltipTrigger>
          <TooltipContent side="bottom" align="start">
            <div className="flex w-64 flex-col gap-m py-s text-start">
              <p className="text-muted-foreground text-body-s font-heavy tracking-wider uppercase">
                {t("productsCount", { count: totalQuantity })}
              </p>
              <ul className="flex flex-col gap-s">
                {listed.map((item) => (
                  <li key={item.id} className="flex min-w-0 items-center gap-m">
                    <ProductPhoto
                      src={item.product?.images?.[0]}
                      sizes="38px"
                      className="h-7 w-auto shrink-0 corner-s"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {item.product?.name}
                    </span>
                    {(item.quantity ?? 1) > 1 && (
                      <span className="text-muted-foreground shrink-0 font-data tabular-nums">
                        ×{item.quantity}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {hidden > 0 && (
                <p className="text-muted-foreground edge-t-s pt-s">
                  {t("moreProducts", { count: hidden })}
                </p>
              )}
            </div>
          </TooltipContent>
        </Tooltip>
      )}
    </>
  );
};
