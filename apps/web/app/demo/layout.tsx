import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";
import { ThemeProvider } from "@/components/theme-provider";

const DemoLayout = async ({ children }: { children: React.ReactNode }) => {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider messages={{ demo: messages.demo }}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <LagonThemeRoot />
        <div className="dashboard theme-lagon min-h-svh bg-background text-foreground">
          {children}
        </div>
      </ThemeProvider>
    </NextIntlClientProvider>
  );
};

export default DemoLayout;
