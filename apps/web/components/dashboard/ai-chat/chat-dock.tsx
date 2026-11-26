"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { usePathname } from "next/navigation";

import { useInstanceConfig } from "@/components/instance-provider";

import { CHAT_DOCK_TRIGGER_ATTRIBUTE, useChatDock } from "./chat-dock-context";
import { ChatModal } from "./chat-modal";
import { ChatSurface } from "./chat-surface";
import { useDashboardChat } from "./use-dashboard-chat";
import { chatAccessOf } from "./util.chat-access";
import type { ChatAccess } from "./util.chat-access";

/** From `md` (the sidebar's own breakpoint) the copilot sits beside the page. */
const SIDE_PANEL_QUERY = "(min-width: 768px)";

/** The page that already is the full chat: the panel would only repeat it. */
const FULL_CHAT_PATH = "/dashboard/ai-assistant";

const focusTrigger = () => {
  document.querySelector<HTMLElement>(`[${CHAT_DOCK_TRIGGER_ATTRIBUTE}]`)?.focus();
};

/**
 * Where the copilot shows, opened by the header's mascot, Cmd+Shift+K and the
 * palette (`ChatDockProvider`). It holds the conversation, so it outlives
 * a change of page, and of layout.
 *
 * From `md` it is a panel on the right, as the browser's assistants are: the
 * page stays in view and answers' links open beside it. From `xl` it takes
 * its own column and the page narrows; below, there would be no room left
 * for the page, so it lies over it. On a phone it is the bottom sheet.
 */
export const ChatDock = ({ planSlug }: { planSlug: string }) => {
  const { open, setOpen, setThinking } = useChatDock();
  const { billingEnabled } = useInstanceConfig();
  const access = chatAccessOf({ planSlug, billingEnabled });
  const chat = useDashboardChat();
  const pathname = usePathname();
  const [beside, setBeside] = useState(false);

  useEffect(() => {
    setThinking(chat.isLoading);
  }, [chat.isLoading, setThinking]);

  useEffect(() => {
    const query = window.matchMedia(SIDE_PANEL_QUERY);
    const sync = () => setBeside(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  // Arriving on the full chat closes the panel: the page is the chat.
  useEffect(() => {
    if (pathname === FULL_CHAT_PATH) setOpen(false);
  }, [pathname, setOpen]);

  if (!beside) {
    return <ChatModal open={open} onOpenChange={setOpen} chat={chat} access={access} />;
  }

  if (!open) return null;

  return <ChatPanel chat={chat} access={access} onClose={() => setOpen(false)} />;
};

interface ChatPanelProps {
  chat: ReturnType<typeof useDashboardChat>;
  access: ChatAccess;
  onClose: () => void;
}

/**
 * The copilot beside the page: a second surface on the dashboard's ground,
 * shaped like the page's own (same margin, radius and shadow). Nothing is
 * modal: the page stays usable around it. Escape closes it from inside, and
 * the focus goes back to the mascot.
 */
const ChatPanel = ({ chat, access, onClose }: ChatPanelProps) => {
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);

  // On arrival the composer takes the focus by itself; on a plan without the
  // assistant there is none, and the panel takes it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel && !panel.contains(document.activeElement)) panel.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const close = () => {
    const hadFocus = panelRef.current?.contains(document.activeElement) ?? false;
    onClose();
    if (hadFocus) requestAnimationFrame(focusTrigger);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // A menu or tooltip inside closes first and claims the key.
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    close();
  };

  return (
    <aside
      ref={panelRef}
      id="ai-chat-panel"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="bg-background shadow-overlay fixed inset-y-2.5 right-2.5 z-40 flex w-[min(400px,calc(100vw-20px))] flex-col overflow-hidden rounded-[20px] outline-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-4 motion-safe:duration-200 xl:static xl:z-auto xl:my-2.5 xl:mr-2.5 xl:w-[400px] xl:shrink-0"
    >
      <ChatSurface
        chat={chat}
        access={access}
        container="panel"
        titleId={titleId}
        onClose={close}
      />
    </aside>
  );
};
