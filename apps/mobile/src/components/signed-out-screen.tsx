import { useShell } from "../shell-store";
import { LouezWebView } from "./louez-web-view";

/** Signed out: one full-screen WebView (sign-in, sign-up, first setup), no tab bar. */
export const SignedOutScreen = () => {
  const signedOut = useShell((state) => state.signedOut);
  return (
    <LouezWebView key={signedOut.generation} screen="signed-out" initialPath={signedOut.path} />
  );
};
