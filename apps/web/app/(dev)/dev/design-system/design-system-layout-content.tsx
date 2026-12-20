import { notFound } from "next/navigation";

import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";

import { UiLabelsProvider } from "@louez/ui";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";
import { DialogCielProvider } from "@/components/shared/dialog-ciel-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { GraphicalColorModeSource } from "@/graphical/color-mode-source";

import { isDesignSystemEnabled } from "./util.design-system-access";

/**
 * The back office's theme root without its session: the dashboard's
 * ThemeProvider and `.theme-lagon` scope, so the board shows exactly what the
 * back office wears, and the editor's mode switch drives next-themes.
 */
export const DesignSystemLayoutContent = async ({ children }: { children: React.ReactNode }) => {
  if (!isDesignSystemEnabled()) {
    notFound();
  }

  const messages = await getMessages();
  // Words for the UI library's own icon buttons (the × of dialogs, chips).
  const tCommon = await getTranslations("common");
  const uiLabels = { close: tCommon("close"), remove: tCommon("remove") };

  return (
    <NextIntlClientProvider messages={messages}>
      <UiLabelsProvider labels={uiLabels}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <GraphicalColorModeSource />
          <LagonThemeRoot />
          <div className="theme-lagon bg-background text-foreground min-h-screen">
            <DialogCielProvider>{children}</DialogCielProvider>
          </div>
        </ThemeProvider>
      </UiLabelsProvider>
    </NextIntlClientProvider>
  );
};
