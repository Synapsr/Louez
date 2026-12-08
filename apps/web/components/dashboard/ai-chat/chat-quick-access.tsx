"use client";

import { useTranslations } from "next-intl";

import { Button, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";

import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { useKeyboardHotkey } from "@/components/shared/keyboard-shortcuts-provider";

import { CHAT_DOCK_TRIGGER_ATTRIBUTE } from "./chat-dock-context";

interface ChatQuickAccessProps {
  /** Whether the copilot is shown (`ChatDock`): the button then reads as pressed. */
  open: boolean;
  onToggle: () => void;
  /** An answer is on its way: the mascot thinks meanwhile. */
  thinking: boolean;
}

/**
 * The copilot's door in the header, next to the bell: its mascot, shaped like
 * the header's other buttons, opening the panel beside the page (the sheet on
 * a phone) from any page, and closing it, like Cmd+Shift+K. While the panel
 * is open the button stays pressed. On a plan without the assistant it opens
 * all the same, and the panel says so. On a touch screen its target reaches 44 px without growing the
 * button the bell sits beside.
 */
export const ChatQuickAccess = ({ open, onToggle, thinking }: ChatQuickAccessProps) => {
  const t = useTranslations("dashboard.aiChat");
  const shortcut = useKeyboardHotkey("aiAssistant");

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              onClick={onToggle}
              aria-label={t("open")}
              aria-expanded={open}
              {...{ [CHAT_DOCK_TRIGGER_ATTRIBUTE]: "" }}
              /* A ghost button, like the bell: the orb needs no grey tile behind it.
                 `size-full` lets the orb fill its own box instead of the
                 button's icon size. */
              className="relative [&_svg]:size-full pointer-coarse:after:absolute pointer-coarse:after:-inset-1 pointer-coarse:after:content-['']"
            />
          }
        >
          {/* 28px in the 40px button, the height of the search and the
            "Nouvelle réservation" pill beside it; the orb stays the assistant's
            one mark of colour in the header. */}
          <AiMascot state={thinking ? "think" : "idle"} role="assistant" size={28} />
        </TooltipTrigger>
        <TooltipContent className="flex items-center gap-3">
          <span>{t("open")}</span>
          <kbd className="bg-muted text-muted-foreground rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium pointer-coarse:hidden">
            {shortcut.label}
          </kbd>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
