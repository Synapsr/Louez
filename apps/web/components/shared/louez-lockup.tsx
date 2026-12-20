import { Logo, LogoIcon } from "@louez/ui";

import { cn } from "@/lib/utils";

/**
 * The brand lockup: the symbol and the word, in ink, on one 28px line. The
 * login page wears it at the column's top left, the sidebar at its head.
 * `wordmarkClassName` lets a container drop the word (the sidebar's rail keeps
 * the mark alone); `markClassName` resizes the mark there.
 */
export function LouezLockup({
  className,
  markClassName,
  wordmarkClassName,
}: {
  className?: string;
  markClassName?: string;
  wordmarkClassName?: string;
}) {
  return (
    <div
      role="img"
      aria-label="Louez"
      className={cn("flex h-7 shrink-0 items-center gap-m", className)}
    >
      <LogoIcon size={28} className={cn("size-7", markClassName)} />
      <Logo className={cn("h-5 w-auto", wordmarkClassName)} />
    </div>
  );
}
