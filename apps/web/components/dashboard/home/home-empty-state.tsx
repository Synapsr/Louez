"use client";

import { type ComponentType, type ReactNode, useId } from "react";

import {
  EmptyIllustration,
  type EmptyIllustrationVariant,
} from "@louez/ui/components/empty-illustration";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@louez/ui/components/empty-state";
import { IconTile } from "@louez/ui/components/icon-tile";
import type { GlassIconProps } from "@louez/ui/icons/glass";
import { cn } from "@louez/utils";

type GlassIcon = ComponentType<GlassIconProps & { uniqueId?: string }>;

type HomeEmptyStateProps = {
  title: string;
  /** A sentence under the title, when the title alone doesn't say it all. */
  description?: ReactNode;
  /** One quiet way forward, under the words, when the state has a useful one. */
  action?: ReactNode;
  /**
   * For a sub-section of a page (one of several on screen): less air around
   * it and the drawing at three quarters, so it doesn't outweigh the page.
   */
  compact?: boolean;
} & (
  | {
      /** The line drawing of what will fill the card (`EmptyIllustration`). */
      illustration: EmptyIllustrationVariant;
      icon?: never;
    }
  | {
      /** The glass icon of what will fill the card, on the white key. */
      icon: GlassIcon;
      illustration?: never;
    }
);

/**
 * The single empty state of the home cards, centred in the card's height: a
 * line drawing of what will fill the card (or, for the states not drawn yet,
 * the dialogs' white key and its glass icon), a title and one line. The
 * drawing carries its own air, so the words sit close under it and read as
 * one group with it. No sky here: several cards can be empty at once,
 * and a screen gets one at most. An action only when it helps, in a quiet
 * variant: the top bar already carries the primary one.
 */
export const HomeEmptyState = ({
  icon: Icon,
  illustration,
  title,
  description,
  action,
  compact = false,
}: HomeEmptyStateProps) => {
  const id = useId();

  return (
    <EmptyState
      className={cn("max-w-full flex-1", compact ? "py-l" : "py-xxl", illustration && "gap-xs")}
    >
      {/* Never wider than the card: on a phone the drawing shrinks to fit. */}
      <EmptyStateMedia className={cn("max-w-full", compact && illustration && "w-[270px]")}>
        {illustration ? (
          <EmptyIllustration variant={illustration} className="animate-enter" />
        ) : Icon ? (
          // The 64px key, its glass icon drawn at 36px.
          <IconTile
            variant="key"
            size="2xl"
            className="animate-enter [&_svg:not([class*='size-'])]:size-9"
          >
            <Icon uniqueId={`${id}-icon`} size={36} />
          </IconTile>
        ) : null}
      </EmptyStateMedia>
      <EmptyStateContent className="flex max-w-sm flex-col items-center gap-s space-y-zero">
        <EmptyStateTitle className="text-body-l font-heavy text-balance">{title}</EmptyStateTitle>
        {description ? <EmptyStateDescription>{description}</EmptyStateDescription> : null}
      </EmptyStateContent>
      {action ? <EmptyStateActions className="mt-m">{action}</EmptyStateActions> : null}
    </EmptyState>
  );
};
