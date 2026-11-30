"use client";

import { Download } from "lucide-react";

import { Button } from "@louez/ui";

import { AppTile } from "@/components/dashboard/app-tile";
import { useInstallPromptEntry } from "@/components/dashboard/install-prompt";

/**
 * Settings → Notifications: the place the install offer always comes back to.
 * The account menu stops offering it for 30 days after « Plus tard »; here it
 * stays while the app can be installed on this device, beside the push card
 * (on iPhone, push needs the app installed first). Gone once installed.
 */
export const InstallAppCard = () => {
  const install = useInstallPromptEntry({ ignoreSnooze: true });

  if (!install.visible) return install.dialog;

  return (
    <>
      <div className="bg-card flex items-start gap-4 rounded-[16px] p-4 shadow-[inset_0_0_0_1px_var(--color-border)] sm:p-5">
        <AppTile size={52} />
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold">{install.title}</p>
          <p className="text-muted-foreground mt-0.5 text-sm">{install.subtitle}</p>
          <Button className="mt-3" onClick={install.open} size="sm">
            <Download />
            {install.action}
          </Button>
        </div>
      </div>
      {install.dialog}
    </>
  );
};
