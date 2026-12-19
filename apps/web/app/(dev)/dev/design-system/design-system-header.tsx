import { LogoIcon } from "@louez/ui";

import { DesignSystemThemeSwitch } from "./design-system-theme-switch";

export const DesignSystemHeader = () => (
  <header className="bg-background/90 sticky top-0 z-30 edge-b-s border-border backdrop-blur">
    <div className="mx-auto flex h-16 max-w-7xl items-center gap-l px-xl lg:px-[calc(var(--space-xxl)*4/3)]">
      <LogoIcon size={28} />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-body-l font-medium">Design system Louez</h1>
        <p className="text-muted-foreground truncate text-body-s">
          Thème Graphical « Louez », portée .theme-lagon
        </p>
      </div>
      <DesignSystemThemeSwitch />
    </div>
  </header>
);
