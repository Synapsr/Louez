import { cn } from "@louez/utils";

/**
 * The pulsing dot that says « modifications non enregistrées », beside its
 * label (the floating save bar, the online store editor's top bar). Still
 * when the system asks for reduced motion.
 */
export const UnsavedChangesDot = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("relative flex size-1.5", className)}>
    <span className="absolute inline-flex h-full w-full corner-full animate-ping bg-warning-ink opacity-75 motion-reduce:animate-none" />
    <span className="relative inline-flex size-1.5 corner-full bg-warning-ink" />
  </span>
);
