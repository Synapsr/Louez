import type { ReactNode } from "react";

import Link from "next/link";

import {
  ListItem,
  ListItemChevron,
  ListItemContent,
  ListItemDescription,
  ListItemLeading,
  ListItemTitle,
  ListItemTrailing,
} from "@louez/ui/components/list";
import { cn } from "@louez/utils";

interface DashboardListRowProps {
  href: string;
  onSelect?: () => void;
  /** Icon tile or avatar. */
  leading: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
  /** Trailing value (amount, count, …) shown before the chevron. */
  meta?: ReactNode;
  className?: string;
}

/**
 * The single row shape of the dashboard lists: an interactive `ListItem`
 * rendered as a link, or as a button when the row selects instead.
 *
 * The affordance is a chevron that is always rendered (rows used to reveal
 * their action on `:hover` only, which never fired on touch devices) and
 * nudges to the right on hover.
 */
export const DashboardListRow = ({
  href,
  onSelect,
  leading,
  title,
  subtitle,
  meta,
  className,
}: DashboardListRowProps) => (
  <ListItem
    interactive
    render={onSelect ? <button type="button" onClick={onSelect} /> : <Link href={href} />}
    className={cn(onSelect && "w-full text-left", className)}
  >
    {/* A row without a picture (`leading={null}`) gets no empty slot and no
        extra gap. The slot runs the row's full height and spaces its children
        as the row does, so a leading made of several parts (the agenda's hour
        and its day thread) lays out as when they sat in the row itself. */}
    {leading != null && leading !== false && leading !== "" && (
      <ListItemLeading className="flex items-center gap-l self-stretch">{leading}</ListItemLeading>
    )}
    <ListItemContent>
      <ListItemTitle>{title}</ListItemTitle>
      <ListItemDescription>{subtitle}</ListItemDescription>
    </ListItemContent>
    {meta && <ListItemTrailing>{meta}</ListItemTrailing>}
    <ListItemChevron />
  </ListItem>
);
