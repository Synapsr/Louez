"use client";

import Link from "next/link";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogTrigger,
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@louez/ui";
import {
  CheckIcon,
  CopyIcon,
  GoogleCalendarIcon,
  InfoCircleIcon,
  OpenInNewIcon,
  RepeatSolidIcon,
} from "@louez/ui/icons";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { CalendarSyncFillIcon } from "@louez/ui/icons/fill";

import { useStoreHasPermission } from "@/contexts/store-context";
import { calendarFeedQueries, integrationsMutations } from "@/lib/queries/integrations.queries";

interface CalendarExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
}

/** Short helper bubble — details live here instead of taking room in the dialog. */
function InfoTooltip({ label }: { label: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={<InfoCircleIcon className="text-muted-foreground size-3.5 cursor-help" />}
        />
        <TooltipContent side="top" className="max-w-xs">
          <p>{label}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** One-click subscription button; disabled until the ICS link is known. */
function SubscribeButton({ href, label }: { href: string | null; label: string }) {
  if (!href) {
    return (
      <Button variant="outline" size="sm" disabled>
        {label}
      </Button>
    );
  }

  return (
    <Button
      variant="outline"
      size="sm"
      render={<a href={href} target="_blank" rel="noopener noreferrer" />}
    >
      {label}
      <OpenInNewIcon data-slot="icon" />
    </Button>
  );
}

export function CalendarExportModal({ open, onOpenChange, storeId }: CalendarExportModalProps) {
  const canManage = useStoreHasPermission("manage_settings");
  const t = useTranslations("dashboard.calendar.export");
  const queryClient = useQueryClient();
  // The ICS token (made on the first opening) and the Google connection, so the primary
  // action can read "connect" or "manage".
  const { data: syncState } = useQuery({ ...calendarFeedQueries.syncState(), enabled: open });
  const regenerate = useMutation(integrationsMutations.regenerateIcsToken());
  const token = syncState?.token ?? null;
  const googleConnected = syncState?.googleConnected ?? false;
  // The textarea fallback serves browsers without the async clipboard API.
  const { copy, copied } = useCopyToClipboard({ legacyFallback: true });

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const icsUrl = token ? `${origin}/api/calendar/ics?store=${storeId}&token=${token}` : null;
  const webcalUrl = icsUrl ? icsUrl.replace(/^https?:/, "webcal:") : null;
  const googleUrl = webcalUrl
    ? `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl)}`
    : null;
  const outlookUrl = icsUrl
    ? `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(icsUrl)}&name=Louez`
    : null;

  const handleCopy = async () => {
    if (!icsUrl) return;
    await copy(icsUrl);
  };

  const handleRegenerate = () => {
    if (!canManage) return;
    regenerate.mutate(undefined, {
      onSuccess: ({ token: renewed }) => {
        queryClient.setQueryData(calendarFeedQueries.syncState().queryKey, {
          token: renewed,
          googleConnected,
        });
        queryClient.setQueryData(calendarFeedQueries.icsToken().queryKey, { token: renewed });
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        <DialogHeader sky="lagon" layout="hero" heroKey={<CalendarSyncFillIcon />}>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <DialogPanel className="space-y-xxl">
          {/* Recommended path — the real integration */}
          <div className="flex items-center gap-l corner-m edge-s p-l">
            <GoogleCalendarIcon className="size-7 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-s">
                <span className="text-body-m font-medium">{t("google.title")}</span>
                <Badge variant={googleConnected ? "success" : "progress"} size="sm">
                  {googleConnected ? t("google.connected") : t("google.recommended")}
                </Badge>
                <InfoTooltip label={t("google.help")} />
              </div>
            </div>
            <Button
              size="sm"
              variant={googleConnected ? "outline" : "default"}
              render={<Link href="/dashboard/settings/integrations/google-calendar" />}
            >
              {googleConnected ? t("google.manage") : t("google.connect")}
            </Button>
          </div>

          {/* Everything else — one click per calendar app */}
          <div className="space-y-m">
            <div className="flex items-center gap-s">
              <h3 className="text-body-m font-medium">{t("subscribe.title")}</h3>
              <InfoTooltip label={t("subscribe.help")} />
            </div>
            <div className="grid grid-cols-2 gap-m">
              <SubscribeButton href={webcalUrl} label={t("subscribe.apple")} />
              <SubscribeButton href={outlookUrl} label={t("subscribe.outlook")} />
              <SubscribeButton href={googleUrl} label={t("subscribe.google")} />
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button variant="outline" size="sm" onClick={handleCopy} disabled={!icsUrl} />
                    }
                  >
                    {copied ? (
                      <CheckIcon data-slot="icon" className="text-success" />
                    ) : (
                      <CopyIcon data-slot="icon" />
                    )}
                    {copied ? t("subscribe.copied") : t("subscribe.copy")}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-xs">
                    <p className="font-data break-all">{icsUrl ?? t("loading")}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          </div>
        </DialogPanel>

        <DialogFooter>
          {canManage && (
            <AlertDialog>
              <AlertDialogTrigger
                render={<Button variant="ghost" isPending={regenerate.isPending} />}
              >
                <RepeatSolidIcon data-slot="icon" />
                {t("regenerate.action")}
              </AlertDialogTrigger>
              <AlertDialogPopup className="sm:max-w-sm">
                <AlertDialogHeader>
                  <AlertDialogIcon tone="destructive">
                    <RepeatSolidIcon />
                  </AlertDialogIcon>
                  <AlertDialogTitle>{t("regenerate.confirmTitle")}</AlertDialogTitle>
                  <AlertDialogDescription>{t("regenerate.hint")}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter variant="stacked">
                  <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
                    {t("cancel")}
                  </AlertDialogClose>
                  <AlertDialogClose
                    render={<Button variant="destructive" size="xl" onClick={handleRegenerate} />}
                  >
                    {t("regenerate.action")}
                  </AlertDialogClose>
                </AlertDialogFooter>
              </AlertDialogPopup>
            </AlertDialog>
          )}

          <DialogClose render={<Button variant="outline" />}>{t("done")}</DialogClose>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
