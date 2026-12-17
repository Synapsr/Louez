"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

interface ChatDockState {
  /**
   * The copilot exists on this dashboard (AI configured, not a demo store):
   * whatever offers to open it (« Explore with AI ») stays away otherwise.
   */
  available: boolean;
  /** Whether the copilot is shown: the side panel, or the sheet on a phone. */
  open: boolean;
  setOpen: (open: boolean) => void;
  openChat: () => void;
  toggleChat: () => void;
  /**
   * Opens the copilot on a new conversation that starts with this message
   * (a page's « Explore with AI »): `ChatDock` sends it once, then clears it.
   */
  ask: (prompt: string) => void;
  pendingPrompt: string | null;
  clearPendingPrompt: () => void;
  /** An answer is on its way: the header's mascot thinks meanwhile. */
  thinking: boolean;
  setThinking: (thinking: boolean) => void;
}

/** What the header's mascot carries, so the focus can go back to it. */
export const CHAT_DOCK_TRIGGER_ATTRIBUTE = "data-ai-chat-trigger";

const ChatDockContext = createContext<ChatDockState | null>(null);

/**
 * Who opens the copilot (the header's mascot, ⌘J, the palette) and
 * where it shows (`ChatDock`, beside the page) live in different parts of the
 * dashboard's frame: this is what they share. It sits in the dashboard
 * layout, so the panel stays open, on the same conversation, from one page to
 * the next — and only for this visit: a reload closes it.
 */
export const ChatDockProvider = ({
  children,
  available,
}: {
  children: ReactNode;
  available: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const [thinking, setThinking] = useState(false);
  const openChat = useCallback(() => setOpen(true), []);
  const toggleChat = useCallback(() => setOpen((current) => !current), []);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const ask = useCallback((prompt: string) => {
    setPendingPrompt(prompt);
    setOpen(true);
  }, []);
  const clearPendingPrompt = useCallback(() => setPendingPrompt(null), []);

  const value = useMemo(
    () => ({
      available,
      open,
      setOpen,
      openChat,
      toggleChat,
      ask,
      pendingPrompt,
      clearPendingPrompt,
      thinking,
      setThinking,
    }),
    [available, open, openChat, toggleChat, ask, pendingPrompt, clearPendingPrompt, thinking],
  );

  return <ChatDockContext.Provider value={value}>{children}</ChatDockContext.Provider>;
};

export const useChatDock = () => {
  const context = useContext(ChatDockContext);
  if (!context) throw new Error("useChatDock must be used inside ChatDockProvider");
  return context;
};
