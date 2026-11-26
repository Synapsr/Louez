"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

interface ChatDockState {
  /** Whether the copilot is shown: the side panel, or the sheet on a phone. */
  open: boolean;
  setOpen: (open: boolean) => void;
  openChat: () => void;
  toggleChat: () => void;
  /** An answer is on its way: the header's mascot thinks meanwhile. */
  thinking: boolean;
  setThinking: (thinking: boolean) => void;
}

/** What the header's mascot carries, so the focus can go back to it. */
export const CHAT_DOCK_TRIGGER_ATTRIBUTE = "data-ai-chat-trigger";

const ChatDockContext = createContext<ChatDockState | null>(null);

/**
 * Who opens the copilot (the header's mascot, Cmd+Shift+K, the palette) and
 * where it shows (`ChatDock`, beside the page) live in different parts of the
 * dashboard's frame: this is what they share. It sits in the dashboard
 * layout, so the panel stays open, on the same conversation, from one page to
 * the next — and only for this visit: a reload closes it.
 */
export const ChatDockProvider = ({ children }: { children: ReactNode }) => {
  const [open, setOpen] = useState(false);
  const [thinking, setThinking] = useState(false);
  const openChat = useCallback(() => setOpen(true), []);
  const toggleChat = useCallback(() => setOpen((current) => !current), []);

  const value = useMemo(
    () => ({ open, setOpen, openChat, toggleChat, thinking, setThinking }),
    [open, openChat, toggleChat, thinking],
  );

  return <ChatDockContext.Provider value={value}>{children}</ChatDockContext.Provider>;
};

export const useChatDock = () => {
  const context = useContext(ChatDockContext);
  if (!context) throw new Error("useChatDock must be used inside ChatDockProvider");
  return context;
};
