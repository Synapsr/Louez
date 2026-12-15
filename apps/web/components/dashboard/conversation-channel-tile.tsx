import { MessageFillIcon, VoiceFillIcon } from "@louez/ui/icons/fill";
import { cn } from "@louez/utils";

/** Chat on Lagon, calls on Prune: the skies their dialogs already wear (SMS, the voice picker). */
const CHANNEL_SKY = { web: "sky-ciel-lagon", phone: "sky-ciel-prune" } as const;

/**
 * A customer conversation's channel at a glance, the same everywhere it is
 * listed or opened: a small tile of its sky, blurred to a wash, the filled
 * glyph in white on it.
 * Decorative: the channel is always said in words next to it.
 */
export const ConversationChannelTile = ({
  channel,
  size = "sm",
  className,
}: {
  channel: "web" | "phone";
  /** `sm` in the list's rows, `md` at the head of a conversation. */
  size?: "sm" | "md";
  className?: string;
}) => {
  const Icon = channel === "phone" ? VoiceFillIcon : MessageFillIcon;
  return (
    <span
      aria-hidden
      className={cn(
        "sky relative inline-flex shrink-0 items-center justify-center overflow-hidden text-white",
        // The sky blurred to a wash of its colours, more abstract at this size;
        // scaled so the blur's soft edge never shows inside the tile.
        "before:scale-150 before:blur-[5px]",
        CHANNEL_SKY[channel],
        size === "sm" ? "size-7 corner-m [&_svg]:size-3.5" : "size-10 corner-l [&_svg]:size-[18px]",
        className,
      )}
    >
      <Icon />
    </span>
  );
};
