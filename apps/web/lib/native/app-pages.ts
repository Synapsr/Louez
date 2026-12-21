/**
 * The pages the Louez app shows in its WebViews, and the addresses of the
 * dashboard host that are no page. The rule is part of the app contract
 * (protocol.ts), so the app applies the same one to the pages it loads.
 */
export { isNativeAppPagePath, isNativeResourcePath } from "@/lib/native/protocol";
