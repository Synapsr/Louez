"use client";

import { Dialog, DialogPopup } from "@louez/ui";

import { ChatSurface } from "./chat-surface";
import type { useDashboardChat } from "./use-dashboard-chat";
import type { ChatAccess } from "./util.chat-access";

interface ChatModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chat: ReturnType<typeof useDashboardChat>;
  access: ChatAccess;
}

/**
 * The copilot where there is no room for it beside the page (below `lg`,
 * `ChatDock`): a dialog, a bottom sheet on a phone. Following a link from an
 * answer closes it, so the record shows.
 */
export const ChatModal = ({ open, onOpenChange, chat, access }: ChatModalProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogPopup
      showCloseButton={false}
      bottomStickOnMobile
      className="dashboard flex h-[min(80vh,720px)] w-full flex-col overflow-hidden sm:max-w-2xl"
    >
      <ChatSurface
        chat={chat}
        access={access}
        container="dialog"
        onClose={() => onOpenChange(false)}
      />
    </DialogPopup>
  </Dialog>
);
