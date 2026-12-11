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
      <div className="bg-card flex items-start gap-xl corner-xl p-xl shadow-card sm:p-xxl">
        <AppTile size={52} />
        <div className="min-w-0 flex-1">
          <p className="text-body-l font-heavy">{install.title}</p>
          <p className="text-muted-foreground mt-xxs text-body-m">{install.subtitle}</p>
          <Button className="mt-l" onClick={install.open} size="sm">
            <Download />
            {install.action}
          </Button>
        </div>
      </div>
      {install.dialog}
    </>
  );
};
