package com.reactnativecommunity.webview;

import java.util.ArrayList;
import java.util.List;

/**
 * Tests the patched react-native-webview popup windows
 * (patches/react-native-webview@*.patch › PopupWindows.java): `pnpm test:native`.
 */
public final class PopupWindowsTest {
    private static int passed = 0;

    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    private static void run(String name, Runnable test) {
        test.run();
        passed++;
        System.out.println("ok - " + name);
    }

    /** Runs posted tasks when told, in order of their delay. */
    static final class Clock implements PopupWindows.Scheduler {
        final List<long[]> delays = new ArrayList<>();
        final List<Runnable> tasks = new ArrayList<>();
        long now = 0;

        @Override
        public void post(Runnable task, long delayMs) {
            delays.add(new long[] {now + delayMs});
            tasks.add(task);
        }

        void advance(long ms) {
            now += ms;
            for (int i = 0; i < tasks.size(); i++) {
                if (delays.get(i)[0] <= now && tasks.get(i) != null) {
                    final Runnable task = tasks.get(i);
                    tasks.set(i, null);
                    task.run();
                }
            }
        }
    }

    public static void main(String[] args) {
        run("a window only from a tap, and only when the app handles it", () -> {
            check(PopupWindows.mayOpen(true, true), "tap with a handler");
            check(!PopupWindows.mayOpen(false, true), "no tap");
            check(!PopupWindows.mayOpen(true, false), "no handler");
            check(!PopupWindows.mayOpen(false, false), "neither");
        });

        run("the first navigation is reported, the window is then destroyed once", () -> {
            Clock clock = new Clock();
            int[] released = {0};
            PopupWindows.Popup popup = new PopupWindows.Popup(clock, () -> released[0]++);
            check(popup.navigate(), "first navigation reported");
            check(!popup.navigate(), "second navigation not reported");
            check(released[0] == 0, "released on the next turn, not inside the callback");
            clock.advance(0);
            check(released[0] == 1 && popup.isReleased(), "released after the navigation");
            clock.advance(PopupWindows.UNUSED_MS);
            check(released[0] == 1, "released once");
        });

        run("a window that never navigates is destroyed after a while", () -> {
            Clock clock = new Clock();
            int[] released = {0};
            PopupWindows.Popup popup = new PopupWindows.Popup(clock, () -> released[0]++);
            clock.advance(PopupWindows.UNUSED_MS - 1);
            check(released[0] == 0, "still there just before the delay");
            clock.advance(1);
            check(released[0] == 1 && popup.isReleased(), "released after the delay");
            check(!popup.navigate(), "a navigation after release is not reported");
            clock.advance(0);
            check(released[0] == 1, "released once");
        });

        System.out.println(passed + " passed, 0 failed");
    }
}
