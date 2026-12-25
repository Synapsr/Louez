import { cn } from "@louez/utils";

/** A payment service's mark: a full square of its own, beside its name. */
export const ServiceLogo = ({ src, className }: { src: string; className?: string }) => (
  <span className={cn("bg-background shrink-0 overflow-hidden corner-s edge-s", className)}>
    <img src={src} alt="" className="size-full object-cover" />
  </span>
);
