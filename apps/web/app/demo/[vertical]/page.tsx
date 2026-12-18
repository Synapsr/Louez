import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { LogoIcon } from "@louez/ui";

import { DemoLauncher } from "@/components/demo/demo-launcher";
import { auth } from "@/lib/auth";
import { isDemoOwnerEmail } from "@/lib/demo/constants";
import { DEMO_COOKIE, parseDemoSessionCookie } from "@/lib/demo/demo-session-cookie";
import { findLiveDemoStore } from "@/lib/demo/start-demo";
import { DEMO_VERTICALS, isDemoVerticalKey } from "@/lib/demo/verticals";
import { isStandaloneMode } from "@/lib/deployment";
import { getStorefrontUrl } from "@/lib/storefront-url";

// Reads the session and the demo cookie: the page is rendered per request.
export const instant = false;

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/**
 * One-click entry to a demo store: /demo/ski, /demo/velo, /demo/evenementiel.
 * The page opens the store from the browser (DemoLauncher), so a link
 * followed by a crawler creates nothing. A visitor already in this trade's
 * demo goes straight back to it.
 */
export default async function DemoEntryPage({ params }: { params: Promise<{ vertical: string }> }) {
  const { vertical } = await params;
  if (isStandaloneMode() || !isDemoVerticalKey(vertical)) notFound();

  const session = await auth();
  if (session?.user && isDemoOwnerEmail(session.user.email)) {
    const demo = parseDemoSessionCookie((await cookies()).get(DEMO_COOKIE)?.value);
    if (demo?.vertical === vertical) {
      const live = await findLiveDemoStore({ userId: session.user.id, storeId: demo.storeId });
      if (live) redirect(getStorefrontUrl(live.slug));
    }
  }

  const trade = DEMO_VERTICALS[vertical];
  const t = await getTranslations("demo.trades");
  // A signed-in owner would lose their session: they choose, nothing starts by itself.
  const signedInToRealAccount = Boolean(session?.user && !isDemoOwnerEmail(session.user.email));
  const autoStart = !signedInToRealAccount;

  return (
    <main className="flex min-h-svh flex-col items-center justify-center px-xxl py-xxl">
      {autoStart ? (
        // Asks for the store as soon as the HTML arrives, before the page's
        // scripts: DemoLauncher takes this answer over. A crawler that runs no
        // script, or follows no form, opens nothing.
        <script dangerouslySetInnerHTML={{ __html: earlyStartScript(vertical) }} />
      ) : null}
      <div className="flex w-full max-w-sm flex-col items-center text-center">
        <LogoIcon size={28} />
        <h1 className="mt-xxl text-display-xs font-heavy text-balance">{trade.store.name}</h1>
        <p className="mt-xs text-body-m text-muted-foreground">{t(vertical)}</p>
        <DemoLauncher vertical={vertical} autoStart={autoStart} signedIn={signedInToRealAccount} />
      </div>
    </main>
  );
}

/**
 * The request DemoLauncher would send, sent by the HTML itself, which also
 * goes to the storefront as soon as the store is ready: neither waits for the
 * page's scripts. An answer that is not a success is left to DemoLauncher.
 */
const earlyStartScript = (vertical: string): string =>
  `window.__louezDemoStart=fetch("/api/demo/start",{method:"POST",headers:{"content-type":"application/json"},body:${JSON.stringify(
    JSON.stringify({ vertical }),
  )}}).then(function(r){return r.json().catch(function(){return {}}).then(function(b){return {ok:r.ok,body:b}})}).catch(function(){return {ok:false,body:{}}}).then(function(a){if(a.ok&&a.body.redirectTo){window.__louezDemoNavigating=true;setTimeout(function(){location.assign(a.body.redirectTo)},120)}return a});`;
