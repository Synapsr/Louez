"use client";

import { CalendarDaysIcon, UserIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Menu, MenuTrigger, MenuPopup, MenuItem, MenuSeparator } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { LogoutButton } from "@/components/storefront/logout-button";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";

interface HeaderAccountButtonProps {
  initials?: string | null;
  customer?: { firstName: string; lastName: string; email: string } | null;
  prefetch?: boolean;
}

export const HeaderAccountButton = ({ initials, customer, prefetch }: HeaderAccountButtonProps) => {
  const t = useTranslations("storefront");
  const className =
    "flex h-12 items-center gap-m corner-full edge-s border-transparent px-s text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:border-border lg:ps-l";

  if (!customer)
    return (
      <StorefrontLink
        href="/account/login"
        prefetch={prefetch}
        aria-label={t("header.signIn")}
        className={className}
      >
        <span className="hidden text-body-m font-medium lg:inline">{t("header.signIn")}</span>
        <IconTile size="sm" shape="round">
          <UserIcon />
        </IconTile>
      </StorefrontLink>
    );

  return (
    <Menu>
      <MenuTrigger aria-label={t("header.myAccount")} className={className}>
        <span className="hidden text-body-m font-medium lg:inline">{t("header.myAccount")}</span>
        <IconTile
          size="sm"
          shape="round"
          tone="primary"
          variant="solid"
          className="text-body-s font-heavy"
        >
          {initials || <UserIcon />}
        </IconTile>
      </MenuTrigger>
      <MenuPopup
        align="end"
        sideOffset={8}
        className="w-72 max-w-[calc(100vw-2rem)] corner-xl before:rounded-[calc(var(--radius-2xl)-1px)] [&_[data-slot=menu-item]]:rounded-[calc(var(--radius-2xl)-var(--spacing)-1px)]"
      >
        <div className="px-l py-l">
          <p className="truncate text-body-m font-heavy">
            {`${customer.firstName} ${customer.lastName}`.trim()}
          </p>
          <p className="truncate text-body-m text-muted-foreground">{customer.email}</p>
        </div>
        <MenuSeparator />
        <MenuItem
          className="min-h-11 px-l sm:min-h-11 [&>svg]:mx-zero"
          render={<StorefrontLink href="/account" prefetch={prefetch} />}
        >
          <CalendarDaysIcon aria-hidden />
          {t("account.myReservations")}
        </MenuItem>
        <MenuItem
          className="min-h-11 px-l sm:min-h-11 [&>svg]:mx-zero"
          render={<StorefrontLink href="/account/profile" prefetch={prefetch} />}
        >
          <UserIcon aria-hidden />
          {t("account.profile.title")}
        </MenuItem>
        <MenuSeparator />
        <LogoutButton menuItem />
      </MenuPopup>
    </Menu>
  );
};
