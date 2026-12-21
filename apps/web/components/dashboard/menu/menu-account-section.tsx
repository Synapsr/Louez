"use client";

import Link from "next/link";

import Gleap from "gleap";
import { useTranslations } from "next-intl";

import {
  AdminShieldIcon,
  BellIcon,
  DownloadIcon,
  GlobeIcon,
  HelpLineIcon,
  MonitorIcon,
  WhatsNewLineIcon,
} from "@louez/ui/icons";

import { useInstallPromptEntry } from "@/components/dashboard/install-prompt";
import { usePushPrimerEntry } from "@/components/dashboard/push-primer";
import { GroupedListRow } from "@/components/dashboard/shared/grouped-list-row";
import { GroupedListSection } from "@/components/dashboard/shared/grouped-list-section";
import { UserAvatar } from "@/components/dashboard/shared/user-avatar";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import { useInstanceConfig } from "@/components/instance-provider";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { useDashboardSidebarData } from "@/contexts/dashboard-sidebar-data-context";
import { useWhatsNew } from "@/hooks/use-whats-new";
import { WHATS_NEW_PAGE_PATH } from "@/lib/whats-new.constants";

import { MenuPrivacyPolicyRow } from "./menu-privacy-policy-row";
import { MenuPromptRow } from "./menu-prompt-row";

/**
 * What the sidebar's account menu and its foot hold: the account, theme and
 * language, the nudges to turn push on and install the app, what's new, help,
 * the privacy policy, and the admin area for Louez staff.
 */
export const MenuAccountSection = () => {
  const t = useTranslations("dashboard.settings.accountSettings");
  const tTheme = useTranslations("dashboard.theme");
  const tLanguage = useTranslations("common.language");
  const tSidebar = useTranslations("dashboard.sidebar");
  const tWhatsNew = useTranslations("dashboard.whatsNew");
  const { userId, userEmail, userImage, isPlatformAdmin } = useDashboardSidebarData();
  // The platform admin area is billing only (app/admin): absent when billing is off.
  const { billingEnabled } = useInstanceConfig();
  const { unseenCount } = useWhatsNew();
  const install = useInstallPromptEntry();
  const push = usePushPrimerEntry();

  return (
    <>
      <GroupedListSection title={t("sections.account")}>
        <GroupedListRow
          render={<Link href="/dashboard/account" />}
          leading={<UserAvatar src={userImage} seed={userId} size={32} className="shrink-0" />}
          chevron
        >
          <span className="flex min-w-0 flex-col">
            <span className="truncate" title={userEmail}>
              {userEmail}
            </span>
            <span className="text-muted-foreground text-body-s font-regular">{t("title")}</span>
          </span>
        </GroupedListRow>
        {/* A row that holds its control: the control is the touch target. */}
        <GroupedListRow icon={MonitorIcon} trailing={<ThemeToggle />} interactive={false}>
          {tTheme("label")}
        </GroupedListRow>
        <GroupedListRow
          icon={GlobeIcon}
          trailing={<LanguageSwitcher className="-my-s -mr-m" />}
          interactive={false}
        >
          {tLanguage("label")}
        </GroupedListRow>
        {push.visible && <MenuPromptRow icon={BellIcon} label={push.label} onOpen={push.open} />}
        {install.visible && (
          <MenuPromptRow icon={DownloadIcon} label={install.label} onOpen={install.open} />
        )}
        <GroupedListRow
          render={<Link href={WHATS_NEW_PAGE_PATH} />}
          icon={WhatsNewLineIcon}
          trailing={
            unseenCount > 0 && (
              /* News is not a task: the sidebar's quiet neutral dot, no count. */
              <span aria-hidden className="bg-muted-foreground/50 size-2 shrink-0 corner-full" />
            )
          }
          chevron
        >
          {tWhatsNew("title")}
          {unseenCount > 0 && <span className="sr-only">{tWhatsNew("unread")}</span>}
        </GroupedListRow>
        <GroupedListRow
          render={<button type="button" onClick={() => Gleap.open()} />}
          icon={HelpLineIcon}
          className="w-full text-left"
        >
          {tSidebar("help")}
        </GroupedListRow>
        <MenuPrivacyPolicyRow />
        {isPlatformAdmin && billingEnabled && (
          <GroupedListRow render={<Link href="/admin" />} icon={AdminShieldIcon} chevron>
            {t("administration")}
          </GroupedListRow>
        )}
      </GroupedListSection>
      {install.dialog}
      {push.dialog}
    </>
  );
};
