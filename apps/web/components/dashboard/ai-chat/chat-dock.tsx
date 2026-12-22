"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { usePathname } from "next/navigation";

import { useSidebar } from "@louez/ui";

import { useAiDataConsent } from "@/components/dashboard/ai-consent/ai-data-consent-provider";
import { useInstanceConfig } from "@/components/instance-provider";

import { CHAT_DOCK_TRIGGER_ATTRIBUTE, useChatDock } from "./chat-dock-context";
import { ChatModal } from "./chat-modal";
import { ChatSurface } from "./chat-surface";
import { useDashboardChat } from "./use-dashboard-chat";
import { chatAccessOf } from "./util.chat-access";
import type { ChatAccess } from "./util.chat-access";
import { closesChatPanel } from "./util.chat-dock";

/**
 * From `lg` the copilot sits beside the page. Narrower, the page would be
 * squeezed under the width its own layout expects (headers overflowing).
 */
const SIDE_PANEL_QUERY = "(min-width: 1024px)";
/**
 * Between `lg` and `xl` the column only fits beside the folded sidebar: with
 * the sidebar open too, the page kept about 370px at 1024 (its two columns
 * overlapped, the header lost its breadcrumb and buttons). There, the dialog.
 */
const SIDE_PANEL_WITH_SIDEBAR_QUERY = "(min-width: 1280px)";

/** The page that already is the full chat: the panel would only repeat it. */
const FULL_CHAT_PATH = "/dashboard/ai-assistant";

const focusTrigger = () => {
  document.querySelector<HTMLElement>(`[${CHAT_DOCK_TRIGGER_ATTRIBUTE}]`)?.focus();
};

/**
 * Where the copilot shows, opened by the header's mascot, ⌘J and the
 * palette (`ChatDockProvider`). It holds the conversation, so it outlives
 * a change of page, and of layout.
 *
 * From `lg` it is a column on the right, as the browser's assistants are:
 * the page narrows beside it, stays in view, and answers' links open there.
 * The column gives up some width on a small screen so the page keeps room.
 * Below, it is the dialog, a bottom sheet on a phone.
 */
export const ChatDock = ({ planSlug }: { planSlug: string }) => {
  const { open, setOpen, setThinking, pendingPrompt, clearPendingPrompt } = useChatDock();
  const { billingEnabled } = useInstanceConfig();
  const access = chatAccessOf({ planSlug, billingEnabled });
  const chat = useDashboardChat();
  const consentNeeded = useAiDataConsent().needs("assistant");
  const pathname = usePathname();
  const [wide, setWide] = useState(false);
  const [veryWide, setVeryWide] = useState(false);
  const { state: sidebarState } = useSidebar();
  const beside = wide && (sidebarState === "collapsed" || veryWide);

  useEffect(() => {
    setThinking(chat.isLoading);
  }, [chat.isLoading, setThinking]);

  useEffect(() => {
    const query = window.matchMedia(SIDE_PANEL_QUERY);
    const withSidebar = window.matchMedia(SIDE_PANEL_WITH_SIDEBAR_QUERY);
    const sync = () => {
      setWide(query.matches);
      setVeryWide(withSidebar.matches);
    };
    sync();
    query.addEventListener("change", sync);
    withSidebar.addEventListener("change", sync);
    return () => {
      query.removeEventListener("change", sync);
      withSidebar.removeEventListener("change", sync);
    };
  }, []);

  // A page asked the copilot something (`ask`): a new conversation, started
  // by that message, once the previous answer is done. Without the
  // assistant in the plan the panel opens all the same and says so.
  // In the app, the message waits for the user's consent (the panel asks),
  // and goes away with the panel when they say « not now ».
  const { startNewChat, send, isLoading } = chat;
  useEffect(() => {
    if (!pendingPrompt || isLoading) return;
    if (consentNeeded) {
      if (!open) clearPendingPrompt();
      return;
    }
    clearPendingPrompt();
    if (!access.available) return;
    startNewChat();
    send(pendingPrompt);
  }, [
    pendingPrompt,
    isLoading,
    consentNeeded,
    open,
    clearPendingPrompt,
    access.available,
    startNewChat,
    send,
  ]);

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
 * shaped like the page's own (same margin, radius and shadow), which makes
 * room for it. Nothing is modal: the page stays usable beside it. Escape
 * closes it from inside, and the focus goes back to the mascot.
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
    // A menu or tooltip inside closes first and claims the key; a key from
    // something portaled (a report's dialog) is never the panel's.
    if (!closesChatPanel(event)) return;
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
      className="bg-background shadow-overlay relative isolate my-l mr-l flex w-[clamp(320px,34vw,400px)] shrink-0 flex-col overflow-hidden corner-xl outline-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-4 motion-safe:duration-200"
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
