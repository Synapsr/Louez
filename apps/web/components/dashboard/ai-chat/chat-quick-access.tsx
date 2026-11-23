"use client";

import { useTranslations } from "next-intl";

import { Button, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";

import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { useKeyboardHotkey } from "@/components/shared/keyboard-shortcuts-provider";

interface ChatQuickAccessProps {
  onOpen: () => void;
  /** An answer is on its way in the modal: the mascot thinks meanwhile. */
  thinking: boolean;
}

/**
 * The copilot's door in the header, next to the bell: its mascot, shaped like
 * the header's other buttons, opening the Cmd+Shift+K modal from any page.
 * On a plan without the assistant it opens the modal all the same, which
 * says so. On a touch screen its target reaches 44 px without growing the
 * button the bell sits beside.
 */
export const ChatQuickAccess = ({ onOpen, thinking }: ChatQuickAccessProps) => {
  const t = useTranslations("dashboard.aiChat");
  const shortcut = useKeyboardHotkey("aiAssistant");

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={onOpen}
              aria-label={t("open")}
              aria-haspopup="dialog"
              className="in-[.theme-lagon]:bg-muted in-[.theme-lagon]:hover:bg-accent relative in-[.theme-lagon]:shadow-none in-[.theme-lagon]:hover:shadow-none pointer-coarse:after:absolute pointer-coarse:after:-inset-1 pointer-coarse:after:content-['']"
            />
          }
        >
          <AiMascot state={thinking ? "think" : "idle"} role="assistant" size={24} />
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
