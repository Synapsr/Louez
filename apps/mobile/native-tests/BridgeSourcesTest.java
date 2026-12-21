package com.reactnativecommunity.webview;

/**
 * Tests the patched react-native-webview bridge message sources
 * (patches/react-native-webview@*.patch › BridgeSources.java): `pnpm test:native`.
 */
public final class BridgeSourcesTest {
    private static int passed = 0;

    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    private static void run(String name, Runnable test) {
        test.run();
        passed++;
        System.out.println("ok - " + name);
    }

    private static final String ORIGIN = "https://app.louez.io";

    public static void main(String[] args) {
        run("the main frame's message carries the page's full URL", () -> {
            String page = "https://app.louez.io/dashboard/reservations?tab=1#top";
            check(page.equals(BridgeSources.reportedUrl(true, ORIGIN, page)), "full URL");
            check(page.equals(BridgeSources.reportedUrl(true, ORIGIN + "/", page)), "origin with a slash");
            check(ORIGIN.equals(BridgeSources.reportedUrl(true, ORIGIN, ORIGIN)), "bare origin");
            check(BridgeSources.reportedUrl(true, ORIGIN, ORIGIN + "?a").endsWith("?a"), "query");
            check(BridgeSources.reportedUrl(true, "http://10.0.2.2:3000", "http://10.0.2.2:3000/dashboard") != null, "dev origin");
        });

        run("an inner frame's message is dropped", () -> {
            check(BridgeSources.reportedUrl(false, ORIGIN, ORIGIN + "/dashboard") == null, "inner frame");
        });

        run("a message from another origin than the page's is dropped", () -> {
            check(BridgeSources.reportedUrl(true, "https://evil.example", ORIGIN + "/dashboard") == null, "other site");
            check(BridgeSources.reportedUrl(true, ORIGIN, "https://app.louez.io.evil.example/") == null, "longer host");
            check(BridgeSources.reportedUrl(true, ORIGIN, "https://app.louez.io:8443/dashboard") == null, "other port");
            check(BridgeSources.reportedUrl(true, ORIGIN, "https://app.louez.iox/") == null, "host prefix");
            check(BridgeSources.reportedUrl(true, "http://app.louez.io", ORIGIN + "/") == null, "other scheme");
        });

        run("no page, an opaque origin or no origin: dropped", () -> {
            check(BridgeSources.reportedUrl(true, ORIGIN, null) == null, "no page");
            check(BridgeSources.reportedUrl(true, null, ORIGIN) == null, "no origin");
            check(BridgeSources.reportedUrl(true, "null", "null/x") == null, "opaque origin");
            check(BridgeSources.reportedUrl(true, "", ORIGIN) == null, "empty origin");
            check(BridgeSources.reportedUrl(true, "/", "/x") == null, "slash only");
        });

        System.out.println(passed + " passed, 0 failed");
    }
}
