"use client";

import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, ChevronDown, Download, Ellipsis, Mail, Pencil, Phone } from "lucide-react";

import {
  Badge,
  Button,
  Menu,
  MenuGroup,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  toastManager,
} from "@louez/ui";
import { Kbd } from "@louez/ui/components/kbd";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

import { ReservationStatusBadge } from "@/components/dashboard/reservation-status-badge";
import { TestBadge } from "@/components/dashboard/test-reservation/test-badge";

import type { ReservationShortcutLabels } from "./use-reservation-shortcuts";

/** One entry of the Actions menu: a disabled one says why under its label. */
export interface ReservationMenuEntry {
  /** Stable: React's key and the item's `data-attr` (`reservation-detail.menu-<id>`). */
  id: string;
  /** The menu's shared leading column: what the entry does, at a glance. */
  icon?: ReactNode;
  label: string;
  shortcut?: string;
  disabledReason?: string;
  destructive?: boolean;
  onSelect?: () => void;
  /** Opens in a new tab (the preparation sheet). */
  href?: string;
}

/** A group of the menu, hairlines between groups; or a submenu (the deposit). */
export type ReservationMenuGroup =
  | { id: string; entries: ReservationMenuEntry[] }
  | {
      id: string;
      submenu: { icon?: ReactNode; label: string; entries: ReservationMenuEntry[] };
    };

const MenuEntry = ({ entry }: { entry: ReservationMenuEntry }) => {
  const content = (
    <>
      {entry.icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{entry.label}</span>
        {entry.disabledReason ? (
          <span className="text-body-s text-muted-foreground">{entry.disabledReason}</span>
        ) : null}
      </span>
      {/* No keyboard on a touch screen: no key either. */}
      {entry.shortcut ? (
        <MenuShortcut className="pointer-coarse:hidden">{entry.shortcut}</MenuShortcut>
      ) : null}
    </>
  );
  return (
    <MenuItem
      variant={entry.destructive ? "destructive" : "default"}
      disabled={Boolean(entry.disabledReason)}
      data-attr={`reservation-detail.menu-${entry.id}`}
      onClick={entry.onSelect}
      render={
        entry.href && !entry.disabledReason ? (
          <a href={entry.href} target="_blank" rel="noopener noreferrer" />
        ) : undefined
      }
    >
      {content}
    </MenuItem>
  );
};

/** The Actions menu: every action, the rare ones included, in five groups. */
const ReservationActionsMenu = ({
  groups,
  open,
  onOpenChange,
  trigger,
  tooltip,
}: {
  groups: ReservationMenuGroup[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
  /** An icon trigger names itself in a tooltip, with its key. */
  tooltip?: { label: string; shortcut: string };
}) => (
  <Menu open={open} onOpenChange={onOpenChange}>
    {tooltip ? (
      <Tooltip>
        <TooltipTrigger render={<MenuTrigger render={trigger} />} />
        <TooltipContent shortcut={tooltip.shortcut}>{tooltip.label}</TooltipContent>
      </Tooltip>
    ) : (
      <MenuTrigger render={trigger} />
    )}
    <MenuPopup align="end" className="w-72">
      {groups.map((group, index) =>
        "submenu" in group ? (
          <MenuGroup key={group.id}>
            {index > 0 ? <MenuSeparator /> : null}
            <MenuSub>
              <MenuSubTrigger data-attr={`reservation-detail.menu-${group.id}`}>
                {group.submenu.icon}
                {group.submenu.label}
              </MenuSubTrigger>
              <MenuSubPopup className="w-64">
                {group.submenu.entries.map((entry) => (
                  <MenuEntry key={entry.id} entry={entry} />
                ))}
              </MenuSubPopup>
            </MenuSub>
          </MenuGroup>
        ) : group.entries.length > 0 ? (
          <MenuGroup key={group.id}>
            {index > 0 ? <MenuSeparator /> : null}
            {group.entries.map((entry) => (
              <MenuEntry key={entry.id} entry={entry} />
            ))}
          </MenuGroup>
        ) : null,
      )}
    </MenuPopup>
  </Menu>
);

/** The number itself copies it, without its #: a light ground on hover, a toast once copied. */
const ReservationNumber = ({ value }: { value: string }) => {
  const t = useTranslations("dashboard.reservations");
  const { copy } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: t("numberCopied"), type: "success" }),
    onError: () => toastManager.add({ title: t("numberCopyError"), type: "error" }),
  });
  return (
    <h1 className="min-w-0 font-display text-body-xl font-medium tabular-nums wrap-anywhere @min-[40rem]/detail:text-display-xs">
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              className="-mx-xs cursor-copy corner-m px-xs text-start outline-none transition-colors hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring/50"
              data-attr="reservation-detail.copy-number"
              onClick={() => void copy(value)}
            />
          }
        >
          #{value}
        </TooltipTrigger>
        <TooltipContent>{t("copyNumber")}</TooltipContent>
      </Tooltip>
    </h1>
  );
};

interface ReservationHeaderProps {
  reservationId: string;
  reservationNumber: string;
  /** "phone" when the voice agent took the reservation. */
  reservationSource?: string | null;
  status: string;
  readOnly: boolean;
  backHref: string;
  /** A landing demo goes back its own way. */
  onBack?: () => void;
  /** Edit is offered (`isReservationEditable`, the member may write). */
  canEdit: boolean;
  onEdit: () => void;
  /** The contract button shows (not on a request, a quote, a booking called off). */
  showContract: boolean;
  onDownloadContract: () => void;
  /** A landing demo's own e-mail window: the header shows its button. */
  onPreviewEmail?: () => void;
  menuGroups: ReservationMenuGroup[];
  phoneMenuGroups: ReservationMenuGroup[];
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  phoneMenuOpen: boolean;
  onPhoneMenuOpenChange: (open: boolean) => void;
  shortcuts: ReservationShortcutLabels;
}

/**
 * The reservation's header: the way back, the number (a click copies it)
 * and its status, Edit, the contract and the Actions menu (one ⋯ on a phone,
 * Edit and the contract inside it). The queue has no row: J and K move along it.
 */
export function ReservationHeader({
  reservationId,
  reservationNumber,
  reservationSource,
  status,
  readOnly,
  backHref,
  onBack,
  canEdit,
  onEdit,
  showContract,
  onDownloadContract,
  onPreviewEmail,
  menuGroups,
  phoneMenuGroups,
  menuOpen,
  onMenuOpenChange,
  phoneMenuOpen,
  onPhoneMenuOpenChange,
  shortcuts,
}: ReservationHeaderProps) {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const backProps = onBack ? { onClick: onBack } : { render: <Link href={backHref} /> };

  return (
    <header>
      <div className="flex items-center gap-m">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                touch
                aria-label={t("counter.queue.back")}
                className="-ms-m shrink-0"
                data-attr="reservation-detail.back"
                {...backProps}
              />
            }
          >
            <ArrowLeft />
          </TooltipTrigger>
          <TooltipContent>{t("counter.queue.back")}</TooltipContent>
        </Tooltip>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-l gap-y-xs">
          <ReservationNumber value={reservationNumber} />
          <span className="flex flex-wrap items-center gap-s">
            <ReservationStatusBadge status={status as never} className="font-medium" />
            <TestBadge reservationId={reservationId} />
            {reservationSource === "phone" ? (
              <Badge variant="submitted">
                <Phone />
                {t("sourcePhone")}
              </Badge>
            ) : null}
          </span>
        </div>

        <div className="hidden shrink-0 items-center gap-m @min-[40rem]/detail:flex">
          {canEdit || readOnly ? (
            <Button
              variant="outline"
              disabled={readOnly || !canEdit}
              onClick={onEdit}
              data-attr="reservation-detail.header-edit"
            >
              <Pencil data-slot="icon" />
              {t("edit.button")}
              <Kbd className="pointer-coarse:hidden">{shortcuts.edit}</Kbd>
            </Button>
          ) : null}
          {onPreviewEmail ? (
            <Button
              variant="outline"
              data-demo-target="reservation-preview-email"
              data-attr="reservation-detail.header-send-email"
              onClick={onPreviewEmail}
            >
              <Mail data-slot="icon" />
              {t("actions.sendEmail")}
            </Button>
          ) : null}
          {showContract ? (
            <Button
              variant="outline"
              data-demo-target="download-contract"
              data-attr="reservation-detail.header-download-contract"
              onClick={onDownloadContract}
              // The visible words name the contract; the key says how.
              aria-label={t("actions.downloadContract")}
            >
              <Download data-slot="icon" />
              {t("actions.downloadContract")}
              <Kbd className="pointer-coarse:hidden">{shortcuts.contract}</Kbd>
            </Button>
          ) : null}
          <ReservationActionsMenu
            groups={menuGroups}
            open={menuOpen}
            onOpenChange={onMenuOpenChange}
            trigger={
              <Button
                variant="outline"
                disabled={readOnly}
                data-attr="reservation-detail.header-more-actions"
              >
                {tCommon("actions")}
                <Kbd className="pointer-coarse:hidden">{shortcuts.actions}</Kbd>
                <ChevronDown data-slot="icon" />
              </Button>
            }
          />
        </div>

        <span className="shrink-0 @min-[40rem]/detail:hidden">
          <ReservationActionsMenu
            groups={phoneMenuGroups}
            open={phoneMenuOpen}
            onOpenChange={onPhoneMenuOpenChange}
            tooltip={{ label: tCommon("actions"), shortcut: shortcuts.actions }}
            trigger={
              <Button
                variant="ghost"
                size="icon"
                touch
                aria-label={tCommon("actions")}
                disabled={readOnly}
                className="-me-m"
                data-attr="reservation-detail.header-more-actions"
              >
                <Ellipsis />
              </Button>
            }
          />
        </span>
      </div>
    </header>
  );
}
