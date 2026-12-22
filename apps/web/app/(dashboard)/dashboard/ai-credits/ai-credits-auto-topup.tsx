"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Switch } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import { LOW_BALANCE_CREDITS } from "@/components/dashboard/ai-credits/util.ai-credits";
import { popularPackIndex } from "@/components/dashboard/ai-credits/util.ai-credits-packs";
import { useStoreHasPermission } from "@/contexts/store-context";
import type { AiCreditPackage } from "@/lib/plans";
import { aiMutations } from "@/lib/queries/ai.queries";

import { AiCreditsAutoTopupDialog, type AutoTopupChoice } from "./ai-credits-auto-topup-dialog";
import { AutoTopupSummary } from "./ai-credits-auto-topup-summary";

const LABEL_ID = "ai-credits-auto-label";
/** How long "Saved" stays after a change. */
const SAVED_MS = 2500;

interface AiCreditsAutoTopupProps {
  enabled: boolean;
  /** The saved threshold; null when none was ever saved (the "Low" one is then proposed). */
  thresholdCredits: number | null;
  /**
   * Index into `packages`; null when nothing was ever saved (the popular pack
   * is then preselected), -1 when the saved pack no longer exists.
   */
  packIndex: number | null;
  packages: AiCreditPackage[];
  /**
   * What was saved when its pack no longer exists (`packIndex` -1): the server
   * still charges these credits and this price, so the sentence says them.
   */
  savedPack: AiCreditPackage | null;
  /**
   * The store already has a billing customer (read from the database, never
   * from Stripe). Without one, the first recharge's card is the one charged.
   */
  hasBillingCustomer: boolean;
}

type AutoTopupSettings = { enabled: boolean; threshold: number; pack: number };

/**
 * Automatic recharge, as one row of the prepaid credits card: its name and
 * its switch, and once on, what it does (the saved sentence) with "Edit".
 * Turning it on or editing it opens the dialog that sets it up step by step;
 * nothing is saved until the dialog saves, and leaving it turns the switch
 * back off. Turning it off saves at once. Both end on "Saved". A member who
 * does not manage the settings reads it only.
 */
export const AiCreditsAutoTopup = ({
  enabled,
  thresholdCredits,
  packIndex,
  packages,
  savedPack,
  hasBillingCustomer,
}: AiCreditsAutoTopupProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tCommon = useTranslations("common");
  const tSettings = useTranslations("dashboard.settings");
  const canManage = useStoreHasPermission("manage_settings");
  const router = useRouter();
  const { mutateAsync: updateAutoTopup } = useMutation(aiMutations.updateCreditsAutoTopup());

  // The saved settings, as saved (a threshold of 0 stays 0); an unset
  // threshold starts at the "Low" one, a configuration never saved on the
  // popular pack.
  const [saved, setSaved] = useState<AutoTopupSettings>(() => ({
    enabled,
    threshold: thresholdCredits ?? LOW_BALANCE_CREDITS,
    pack:
      packages.length === 0
        ? -1
        : packIndex === null
          ? popularPackIndex(packages.length)
          : Math.max(0, packIndex),
  }));
  // The saved pack that left the catalogue, until the owner saves another.
  const [stalePack, setStalePack] = useState(packIndex === -1 ? savedPack : null);
  const [dialogOpen, setDialogOpen] = useState(false);
  // A new key per opening: the dialog starts over on its first step.
  const [dialogKey, setDialogKey] = useState(0);
  const [switching, setSwitching] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!justSaved) return;
    const timer = window.setTimeout(() => setJustSaved(false), SAVED_MS);
    return () => window.clearTimeout(timer);
  }, [justSaved]);

  /** Whether it was saved: the screen says why it was not in its own words. */
  const save = async (next: AutoTopupSettings): Promise<boolean> => {
    try {
      await updateAutoTopup({
        enabled: next.enabled,
        thresholdCredits: next.threshold,
        packIndex: next.pack,
      });
    } catch {
      return false;
    }
    setSaved(next);
    setStalePack(null);
    setJustSaved(true);
    router.refresh();
    return true;
  };

  const openDialog = () => {
    setError(false);
    setJustSaved(false);
    setDialogKey((key) => key + 1);
    setDialogOpen(true);
  };

  const turnOff = async () => {
    setSwitching(true);
    setError(false);
    setJustSaved(false);
    const ok = await save({ ...saved, enabled: false });
    setSwitching(false);
    if (!ok) setError(true);
  };

  const handleDialogSave = async ({ threshold, pack }: AutoTopupChoice) => {
    const ok = await save({ enabled: true, threshold, pack });
    if (ok) setDialogOpen(false);
    return ok;
  };

  const handleSwitch = (checked: boolean) => {
    if (checked) openDialog();
    else void turnOff();
  };

  // What the server charges: the saved pack, even when it left the catalogue.
  const pack = stalePack ?? packages[saved.pack];

  return (
    // A row of the balance's frame: the frame draws the hairline above.
    <div className="space-y-l p-xl">
      <div className="flex items-start justify-between gap-xl">
        <div className="min-w-0 space-y-xxs">
          <p id={LABEL_ID} className="text-body-m font-medium">
            {t("autoTopup.title")}
          </p>
          <p className="text-muted-foreground text-body-m">{t("autoTopup.description")}</p>
          {!canManage && (
            <p className="text-muted-foreground text-body-s">{tSettings("readOnlyNotice")}</p>
          )}
        </div>
        <div className="mt-xxs flex shrink-0 items-center gap-l">
          {/* Always in the page, so "Saved" is announced when it appears. */}
          <p
            role="status"
            className="text-reservation-confirmed-text flex items-center gap-s text-body-m font-medium"
          >
            {justSaved && (
              <>
                <Check aria-hidden className="size-4" />
                {t("autoTopup.saved")}
              </>
            )}
          </p>
          {/* On while its dialog is open; a 44px hit area on a phone. */}
          <Switch
            aria-labelledby={LABEL_ID}
            checked={saved.enabled || dialogOpen}
            disabled={switching || !canManage}
            onCheckedChange={handleSwitch}
            className="data-unchecked:bg-muted-foreground/75 relative after:absolute after:-inset-x-1.5 after:-inset-y-3 sm:after:hidden"
          />
        </div>
      </div>

      {saved.enabled && pack && (
        <div className="flex flex-col gap-l sm:flex-row sm:items-center sm:justify-between sm:gap-xxl">
          <p className="text-muted-foreground max-w-prose text-body-m text-pretty">
            <AutoTopupSummary threshold={saved.threshold} pack={pack} />
          </p>
          {canManage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              touch
              className="shrink-0 self-start sm:self-auto"
              onClick={openDialog}
            >
              {tCommon("edit")}
            </Button>
          )}
        </div>
      )}

      {error && <FieldError role="alert">{t("topup.errors.generic")}</FieldError>}

      {packages.length > 0 && (
        <AiCreditsAutoTopupDialog
          key={dialogKey}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          initial={{ threshold: String(saved.threshold), pack: Math.max(0, saved.pack) }}
          packages={packages}
          hasBillingCustomer={hasBillingCustomer}
          onSave={handleDialogSave}
        />
      )}
    </div>
  );
};
