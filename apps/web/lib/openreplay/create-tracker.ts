import { openReplayProxyPath } from "./ingest-point";
import type { OpenReplayPrivacyProfile } from "./tab-tracker";

/**
 * `dashboard`: what is typed is recorded, except in a password field. The
 * credential fields (`FormPassword`, `FormOtp`) are marked
 * `data-openreplay-obscured`, which keeps a revealed password and a code's
 * digits out of the recording too.
 */
const getPrivacyProfileTrackerOptions = (privacyProfile: OpenReplayPrivacyProfile) => {
  if (privacyProfile === "dashboard") {
    return {
      defaultInputMode: 0,
      obscureTextEmails: false,
      obscureTextNumbers: false,
      obscureInputEmails: false,
      obscureInputNumbers: false,
      obscureInputDates: false,
    } as const;
  }

  return {
    privateMode: true,
    obscureTextEmails: true,
    obscureTextNumbers: true,
    obscureInputEmails: true,
    obscureInputNumbers: true,
    obscureInputDates: true,
  } as const;
};

/** Built by the tab's first recorded surface, whose masking it keeps (`startTabTracker`). */
export const createOpenReplayTracker = async (
  projectKey: string,
  privacyProfile: OpenReplayPrivacyProfile,
) => {
  const { default: Tracker } = await import("@openreplay/tracker");

  return new Tracker({
    projectKey,
    // The app forwards to the configured ingest point (app/api/openreplay).
    ingestPoint: `${window.location.origin}${openReplayProxyPath}`,
    respectDoNotTrack: true,
    ...getPrivacyProfileTrackerOptions(privacyProfile),
    network: {
      sessionTokenHeader: false,
      failuresOnly: false,
      capturePayload: false,
      captureInIframes: false,
      ignoreHeaders: true,
    },
    // No canvas is recorded: each snapshot reads a canvas's pixels back on the
    // main thread, which a live WebGL canvas pays for in long freezes, and the
    // canvases on screen are decoration (skies, maps) or a signature.
    canvas: { disableCanvas: true },
  });
};
