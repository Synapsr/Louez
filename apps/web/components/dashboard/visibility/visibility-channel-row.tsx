import type { ComponentType, ReactNode } from "react";

import Link from "next/link";

import { ChevronRight } from "lucide-react";

/**
 * A channel the guide points to without a step of its own (reeent, the
 * website widget, the AI assistants), a row of the framed list that links to
 * its page. A brand shows its own mark (`leading`), the rest a plain icon in
 * the same slot, so the titles line up; a state (`trailing`) sits before the
 * chevron.
 */
export const VisibilityChannelRow = ({
  href,
  icon: Icon,
  leading,
  title,
  description,
  trailing,
  onClick,
}: {
  href: string;
  /** Text, or text with a partner's logo in it. */
  title: ReactNode;
  description: string;
  trailing?: ReactNode;
  onClick?: () => void;
} & (
  | { icon: ComponentType<{ className?: string }>; leading?: never }
  | { leading: ReactNode; icon?: never }
)) => (
  <li>
    <Link
      href={href}
      onClick={onClick}
      className="hover:bg-accent/50 flex items-center gap-l px-xl py-l transition-colors outline-none focus-visible:bg-accent/50"
    >
      <span className="text-muted-foreground flex size-8 shrink-0 items-center justify-center">
        {leading ?? (Icon && <Icon className="size-5" />)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-m font-medium">{title}</span>
        <span className="text-muted-foreground block truncate text-body-m">{description}</span>
      </span>
      {trailing && <span className="shrink-0">{trailing}</span>}
      <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
    </Link>
  </li>
);
