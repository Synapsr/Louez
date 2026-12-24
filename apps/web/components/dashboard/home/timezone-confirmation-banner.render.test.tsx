import "@/lib/testing/install-dom";
// Before the banner, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount, pointerClick, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// A store that never chose its time zone is asked once whether its country's
// main one is right: "Yes" records it, "Edit" leads to the settings.

let refreshed = 0;
const router = { refresh: () => (refreshed += 1) };
mock.module("next/navigation", { namedExports: { useRouter: () => router } });
// A link as the page renders it, without the app's router.
mock.module("next/link", {
  defaultExport: ({ href, children, ...props }: { href: string; children?: unknown }) => (
    <a {...props} href={href}>
      {children as never}
    </a>
  ),
});

let Banner: typeof import("./timezone-confirmation-banner").TimezoneConfirmationBanner;
before(async () => {
  ({ TimezoneConfirmationBanner: Banner } = await import("./timezone-confirmation-banner"));
});

const runtimeTimezone = process.env.TZ;
// A finished mutation would otherwise keep the process open for five minutes.
const queryClient = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } });
let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
  if (runtimeTimezone === undefined) delete process.env.TZ;
  else process.env.TZ = runtimeTimezone;
});

const renderBanner = ({
  country,
  timezone,
  browser,
  role = "owner",
}: {
  country: string;
  timezone: string;
  /** The zone the browser reports. */
  browser: string;
  role?: "owner" | "member";
}) => {
  process.env.TZ = browser;
  const calls = controlledRpc({ updateCompany: {} });
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={queryClient}>
          <StoreProvider
            storeId="store"
            currency="USD"
            storeSlug="shop"
            storeName="Shop"
            role={role}
          >
            <Banner country={country} timezone={timezone} />
          </StoreProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  return { ...view, calls };
};

const US = { country: "US", timezone: "America/New_York", browser: "America/New_York" };

test("asks a store of a country with several time zones, and records its answer", async () => {
  const { container, calls } = renderBanner(US);
  assert.match(container.textContent ?? "", /Is this your store's local time\?/);
  assert.match(container.textContent ?? "", /New York \(\d{1,2}:\d{2}\s[AP]M\)/);
  assert.ok(container.querySelector('a[href="/dashboard/settings/company"]'));

  const yes = [...container.querySelectorAll<HTMLElement>("button")].find(
    (button) => button.textContent?.trim() === "Yes",
  );
  assert.ok(yes);
  pointerClick(yes);
  await settle();
  assert.match((await calls[0]?.sent) ?? "", /"timezone":"America\/New_York"/);
  assert.equal(refreshed, 1);
});

test("asks a French store whose browser is overseas, and no other", () => {
  const france = { country: "FR", timezone: "Europe/Paris" };
  assert.match(
    renderBanner({ ...france, browser: "Indian/Reunion" }).container.textContent ?? "",
    /Is this your store's local time\?/,
  );
  unmount?.();
  assert.equal(renderBanner({ ...france, browser: "Europe/Paris" }).container.textContent, "");
});

test("asks nothing of a member who cannot change the settings", () => {
  assert.equal(renderBanner({ ...US, role: "member" }).container.textContent, "");
});
