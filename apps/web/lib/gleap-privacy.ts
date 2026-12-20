import type Gleap from "gleap";

type GleapPrivacyControls = Pick<
  typeof Gleap,
  | "setReplayOptions"
  | "setNetworkLogsBlacklist"
  | "setMaxNetworkRequests"
  | "disableConsoleLogOverwrite"
  | "setDisablePageTracking"
>;

/** Every address contains it: a network log blacklisted with it keeps no request. */
const EVERY_ADDRESS = "/";

/**
 * Inside the Louez app the support widget keeps nothing of the session but
 * what the user writes to support, whatever the Gleap project's remote
 * settings say. Called right after `Gleap.initialize`, before the remote
 * settings arrive.
 *
 * The SDK has no switch for its session replay: the project's
 * `enableWebReplays` starts it. Each recorded event is emptied before Gleap
 * keeps it (rrweb's `packFn`), and the page is blocked and masked in case a
 * later SDK ignores `packFn`. The network log keeps no request, and neither
 * the console nor the visited pages are logged.
 */
export function restrictGleapInNativeApp(gleap: GleapPrivacyControls): void {
  gleap.setReplayOptions({
    packFn: () => ({}),
    blockSelector: "body",
    maskAllInputs: true,
    maskTextSelector: "*",
    recordCanvas: false,
    collectFonts: false,
    inlineImages: false,
    sampling: { mousemove: false, mouseInteraction: false, scroll: 0, input: "last" },
  });
  gleap.setNetworkLogsBlacklist([EVERY_ADDRESS]);
  gleap.setMaxNetworkRequests(0);
  gleap.disableConsoleLogOverwrite();
  gleap.setDisablePageTracking(true);
}
