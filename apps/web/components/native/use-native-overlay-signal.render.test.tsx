import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { Dialog, DialogPopup, DialogTitle, Sheet, SheetContent, SheetTitle } from "@louez/ui";

import { LOUEZ_NATIVE_EVENT, type NativeToWebMessage } from "@/lib/native/protocol";
import { enableMockTimers, mount, tick } from "@/lib/testing/dom";

// Android's Back on a dialog opened from a sheet (a report from a
// conversation): the app forgets the overlay at once, the page closes the
// dialog alone, and says the sheet is still open, so the next Back closes it
// instead of leaving the page.

mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ refresh: () => {} }) },
});

let useNativeOverlaySignal: typeof import("./use-native-overlay-signal").useNativeOverlaySignal;
let useNativeAppEvents: typeof import("./use-native-app-events").useNativeAppEvents;
before(async () => {
  ({ useNativeOverlaySignal } = await import("./use-native-overlay-signal"));
  ({ useNativeAppEvents } = await import("./use-native-app-events"));
});

/** What the app heard: the `overlay` signals, in order. */
let overlaySignals: boolean[] = [];
const noop = () => {};

beforeEach(() => {
  enableMockTimers();
  overlaySignals = [];
  // The bridge reads Node's CustomEvent: the page's must be the same.
  Object.assign(globalThis, { CustomEvent: window.CustomEvent });
  Object.assign(window, {
    LouezNative: {
      platform: "android",
      appVersion: "1.0.0",
      protocolVersion: 1,
      postMessage: (json: string) => {
        const message = JSON.parse(json) as { type: string; params: { open?: boolean } };
        if (message.type === "overlay") overlaySignals.push(Boolean(message.params.open));
      },
    },
  });
  // happy-dom lays nothing out: every popup in the page is on screen.
  window.HTMLElement.prototype.getClientRects = () => ({ length: 1 }) as DOMRectList;
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  Reflect.deleteProperty(window, "LouezNative");
  mock.timers.reset();
});

const Bridge = () => {
  useNativeOverlaySignal();
  useNativeAppEvents(noop);
  return null;
};

const Page = () => {
  const [sheetOpen, setSheetOpen] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  return (
    <>
      <Bridge />
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent>
          <SheetTitle>Conversation</SheetTitle>
          <button type="button" onClick={() => setDialogOpen(true)}>
            Report
          </button>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogPopup>
              <DialogTitle>Report</DialogTitle>
            </DialogPopup>
          </Dialog>
        </SheetContent>
      </Sheet>
    </>
  );
};

/** The app's event, as it delivers it (apps/mobile use-android-back.ts). */
const deliver = (message: NativeToWebMessage) =>
  act(() => {
    window.dispatchEvent(new window.CustomEvent(LOUEZ_NATIVE_EVENT, { detail: message }));
  });

const isOpen = (slot: string) =>
  document.querySelector(`[data-slot="${slot}"][data-open]`) !== null;

test("Back closes the dialog alone and says the sheet under it is still open", async () => {
  const view = mount(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  await tick(50);
  // The dialog opens from the sheet, as a report does from a conversation.
  const report = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Report",
  );
  assert.ok(report, "the sheet's report button");
  act(() => report.click());
  await tick(50);
  await tick(50);
  assert.equal(isOpen("sheet-popup"), true);
  assert.equal(isOpen("dialog-popup"), true);
  assert.equal(overlaySignals.at(-1), true, "the app knows an overlay is open");

  // happy-dom shows the close button's tooltip on the focus it gets there,
  // and Escape closes that first; a phone shows none. The popup takes the focus.
  const popup = document.querySelector<HTMLElement>('[data-slot="dialog-popup"]');
  assert.ok(popup);
  act(() => popup.focus());
  await tick(50);
  overlaySignals = [];

  // First Back: the app now believes nothing is open.
  deliver({ type: "overlay.close" });
  await tick(50);
  assert.equal(isOpen("dialog-popup"), false, "the top overlay closed");
  assert.equal(isOpen("sheet-popup"), true, "the sheet under it stays");
  assert.deepEqual(overlaySignals, [true], "the page tells the app the sheet is still open");

  // Second Back closes the sheet: nothing is left, as the app already believes.
  overlaySignals = [];
  deliver({ type: "overlay.close" });
  await tick(50);
  assert.equal(isOpen("sheet-popup"), false);
  assert.deepEqual(overlaySignals, []);
});
