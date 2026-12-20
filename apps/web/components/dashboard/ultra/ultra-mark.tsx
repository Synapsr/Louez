import type { ReactNode } from "react";

import { cn } from "@louez/utils";

import styles from "./ultra-look.module.css";

const SIZES = {
  // The menu's badge beside the logo.
  sm: "h-6 px-[10px] text-[12.5px] font-[600] tracking-[-0.01em]",
  // The plan's name in the subscription page's header.
  lg: "h-[38px] px-l text-[21px] font-[700] tracking-[-0.01em]",
};

/**
 * « Ultra » as a black pill with a light-catching edge, wherever the plan names itself:
 * the menu's badge and the plan page's header.
 */
export function UltraMark({
  size = "sm",
  className,
  children = "Ultra",
}: {
  size?: keyof typeof SIZES;
  className?: string;
  children?: ReactNode;
}) {
  return <span className={cn(styles.mark, SIZES[size], className)}>{children}</span>;
}
