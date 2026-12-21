package com.reactnativecommunity.webview;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Tests the patched react-native-webview navigation decisions
 * (patches/react-native-webview@*.patch › NavigationDecisions.java), compiled
 * from the patched node_modules source with plain javac: `pnpm test:native`.
 */
public final class NavigationDecisionsTest {
    private static int passed = 0;

    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    private static void run(String name, ThrowingRunnable test) throws Exception {
        test.run();
        passed++;
        System.out.println("ok - " + name);
    }

    interface ThrowingRunnable {
        void run() throws Exception;
    }

    /** UI thread: await() on its own thread, result collected. */
    private static Thread ui(NavigationDecisions<String> decisions, NavigationDecisions.Live navigation,
                             long timeoutMs, AtomicReference<NavigationDecisions.State> result) {
        Thread thread = new Thread(() -> result.set(decisions.await(navigation, timeoutMs, "https://app.louez.io/x")));
        thread.start();
        return thread;
    }

    public static void main(String[] args) throws Exception {
        run("decision paused between lookup and delivery while the UI thread times out: delivered once, not lost", () -> {
            NavigationDecisions<String> decisions = new NavigationDecisions<>();
            NavigationDecisions.Live navigation = decisions.open();
            CountDownLatch lookedUp = new CountDownLatch(1);
            decisions.afterLookupForTests = () -> {
                lookedUp.countDown();
                // Paused right after reading the (still live) navigation; the
                // UI thread times out (50 ms) and tries to expire it meanwhile.
                try {
                    Thread.sleep(300);
                } catch (InterruptedException ignored) {
                }
            };
            AtomicReference<NavigationDecisions.State> result = new AtomicReference<>();
            Thread uiThread = ui(decisions, navigation, 50, result);
            AtomicReference<String> toLoad = new AtomicReference<>("unset");
            Thread callback = new Thread(() -> toLoad.set(decisions.decide(navigation.id, true)));
            callback.start();
            check(lookedUp.await(1, TimeUnit.SECONDS), "callback did not look up");
            uiThread.join(2000);
            callback.join(2000);
            // The UI thread saw the decision when expiring: it allows the
            // navigation itself; the callback must not load it a second time.
            check(result.get() == NavigationDecisions.State.ALLOW, "UI result " + result.get());
            check(toLoad.get() == null, "callback would load again: " + toLoad.get());
            // Nothing left behind.
            decisions.afterLookupForTests = null;
            check(decisions.decide(navigation.id, true) == null, "entry left behind");
        });

        run("same pause with a BLOCK decision: blocked, nothing loaded", () -> {
            NavigationDecisions<String> decisions = new NavigationDecisions<>();
            NavigationDecisions.Live navigation = decisions.open();
            decisions.afterLookupForTests = () -> {
                try {
                    Thread.sleep(300);
                } catch (InterruptedException ignored) {
                }
            };
            AtomicReference<NavigationDecisions.State> result = new AtomicReference<>();
            Thread uiThread = ui(decisions, navigation, 50, result);
            AtomicReference<String> toLoad = new AtomicReference<>("unset");
            Thread callback = new Thread(() -> toLoad.set(decisions.decide(navigation.id, false)));
            callback.start();
            uiThread.join(2000);
            callback.join(2000);
            check(result.get() == NavigationDecisions.State.BLOCK, "UI result " + result.get());
            check(toLoad.get() == null, "loaded a blocked navigation");
        });

        run("decision arriving after expiry: consumed once, loaded if allowed", () -> {
            NavigationDecisions<String> decisions = new NavigationDecisions<>();
            NavigationDecisions.Live navigation = decisions.open();
            AtomicReference<NavigationDecisions.State> result = new AtomicReference<>();
            ui(decisions, navigation, 20, result).join(2000);
            check(result.get() == NavigationDecisions.State.UNDECIDED, "not blocked on timeout");
            check("https://app.louez.io/x".equals(decisions.decide(navigation.id, true)), "not loaded");
            check(decisions.decide(navigation.id, true) == null, "loaded twice");
        });

        run("late BLOCK after expiry: consumed, nothing loaded", () -> {
            NavigationDecisions<String> decisions = new NavigationDecisions<>();
            NavigationDecisions.Live navigation = decisions.open();
            AtomicReference<NavigationDecisions.State> result = new AtomicReference<>();
            ui(decisions, navigation, 20, result).join(2000);
            check(decisions.decide(navigation.id, false) == null, "blocked navigation loaded");
            check(decisions.decide(navigation.id, true) == null, "entry not consumed");
        });

        run("decision in time: the UI thread applies it, nothing to load later", () -> {
            NavigationDecisions<String> decisions = new NavigationDecisions<>();
            for (boolean allow : new boolean[] {true, false}) {
                NavigationDecisions.Live navigation = decisions.open();
                AtomicReference<NavigationDecisions.State> result = new AtomicReference<>();
                Thread uiThread = ui(decisions, navigation, 2000, result);
                Thread.sleep(30);
                check(decisions.decide(navigation.id, allow) == null, "load requested for a live navigation");
                uiThread.join(2000);
                check(result.get() == (allow ? NavigationDecisions.State.ALLOW : NavigationDecisions.State.BLOCK),
                    "UI result " + result.get());
            }
        });

        run("many concurrent races: every allowed navigation is delivered exactly once", () -> {
            NavigationDecisions<String> decisions = new NavigationDecisions<>();
            int delivered = 0;
            for (int i = 0; i < 300; i++) {
                NavigationDecisions.Live navigation = decisions.open();
                AtomicReference<NavigationDecisions.State> result = new AtomicReference<>();
                Thread uiThread = ui(decisions, navigation, 1, result);
                AtomicReference<String> toLoad = new AtomicReference<>();
                Thread callback = new Thread(() -> toLoad.set(decisions.decide(navigation.id, true)));
                callback.start();
                uiThread.join(2000);
                callback.join(2000);
                int byUi = result.get() == NavigationDecisions.State.ALLOW ? 1 : 0;
                int byLateDecision = toLoad.get() != null ? 1 : 0;
                check(byUi + byLateDecision == 1, "iteration " + i + ": ui=" + result.get() + " late=" + toLoad.get());
                delivered++;
            }
            check(delivered == 300, "delivered " + delivered);
        });

        System.out.println(passed + " passed, 0 failed");
    }
}
