"use client";
import { ShoppingBagIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge, Button } from "@louez/ui";
import { cn } from "@louez/utils";
export const CartTriggerView = ({
  count,
  open,
  className,
}: {
  count: number;
  open: () => void;
  className?: string;
}) => {
  const t = useTranslations("storefront.cart");
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-lg"
      aria-label={count > 0 ? t("openWithCount", { count }) : t("open")}
      className={cn("relative size-12 corner-full", className)}
      onClick={open}
    >
      <ShoppingBagIcon aria-hidden className="size-5" />
      {count > 0 ? (
        <Badge aria-hidden variant="default" size="count" className="absolute -top-0.5 -right-0.5">
          {count > 99 ? "99+" : count}
        </Badge>
      ) : null}
    </Button>
  );
};
