"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { SignedDocumentType } from "@louez/db/schema";
import {
  Button,
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
  Checkbox,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  Input,
  Label,
  Popover,
  PopoverDescription,
  PopoverPopup,
  PopoverTrigger,
} from "@louez/ui";
import { FileTextIcon, HelpCircleIcon } from "@louez/ui/icons";

import { SignaturePad } from "@/components/signature/signature-pad";
import type { Locale } from "@/i18n/config";
import { signingMutations } from "@/lib/queries/signing.queries";
import type { SigningSummary } from "@/lib/signing/signing-summary";

import { SigningClosed } from "./signing-closed";
import { SigningLanguageMenu } from "./signing-language-menu";
import { SigningSummaryList } from "./signing-summary-list";
import { outcomeOf, type SigningOutcome } from "./util.signing-outcome";

interface SigningScreenProps {
  /** The link's page, its routes below it. */
  path: string;
  locale: Locale;
  documentType: SignedDocumentType;
  /** The fingerprint of the document as this page shows it. */
  openedHash: string;
  summary: SigningSummary;
}

/**
 * The customer reads the document (its summary here, the PDF a tap away),
 * writes their name, signs on the pad and confirms. Full screen on a phone or a
 * tablet, in portrait or landscape; the language is theirs to choose.
 */
export const SigningScreen = ({
  path,
  locale,
  documentType,
  openedHash,
  summary,
}: SigningScreenProps) => {
  const t = useTranslations("signing");
  const router = useRouter();
  const [signerName, setSignerName] = useState(summary.customerName);
  const [signature, setSignature] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [outcome, setOutcome] = useState<SigningOutcome | null>(null);
  const submission = useMutation({
    ...signingMutations.submit(path),
    onSuccess: () => setOutcome("signed"),
    onError: (error) => setOutcome(outcomeOf(error)),
  });
  const pending = submission.isPending;

  const canSubmit = signerName.trim().length > 0 && signature !== null && accepted && !pending;

  const submit = () => {
    if (!canSubmit || !signature) return;
    setOutcome(null);
    submission.mutate({ signerName: signerName.trim(), signature, openedHash, locale });
  };

  if (outcome === "signed" || outcome === "closed") {
    return <SigningClosed reason={outcome} />;
  }

  return (
    <div className="space-y-xl">
      <header className="flex items-center justify-between gap-l">
        <div className="flex min-w-0 items-center gap-l">
          {summary.store.logoUrl && (
            // A store's logo, of any size, from its own storage.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={summary.store.logoUrl}
              alt=""
              className="h-10 w-auto max-w-32 object-contain"
            />
          )}
          <span className="truncate text-body-l font-medium">{summary.store.name}</span>
        </div>
        <SigningLanguageMenu path={path} locale={locale} label={t("language")} />
      </header>

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-l">
          <div className="min-w-0 space-y-xs">
            <CardTitle className="text-body-xl">{t(`documents.${documentType}`)}</CardTitle>
            <p className="text-body-m text-muted-foreground">
              {t("reservation", { number: summary.reservationNumber })}
            </p>
          </div>
          <Popover>
            <PopoverTrigger
              render={<Button variant="ghost" size="icon" aria-label={t("helpLabel")} />}
            >
              <HelpCircleIcon />
            </PopoverTrigger>
            <PopoverPopup className="max-w-xs">
              <PopoverDescription>{t("help")}</PopoverDescription>
            </PopoverPopup>
          </Popover>
        </CardHeader>
        <CardPanel className="space-y-xl">
          <SigningSummaryList summary={summary} />
          <Button
            variant="outline"
            className="w-full"
            render={<a href={`${path}/document?lang=${locale}`} target="_blank" rel="noreferrer" />}
          >
            <FileTextIcon data-slot="icon" />
            {t("readDocument")}
          </Button>
        </CardPanel>
      </Card>

      <Card>
        <CardPanel className="space-y-xl">
          <div className="space-y-m">
            <Label htmlFor="signing-signer-name">{t("signerName")}</Label>
            <Input
              id="signing-signer-name"
              value={signerName}
              onChange={(event) => setSignerName(event.target.value)}
              maxLength={255}
              autoComplete="name"
              disabled={pending}
            />
          </div>
          <SignaturePad
            onChange={setSignature}
            placeholder={t("signHere")}
            clearLabel={t("clear")}
            disabled={pending}
          />
          <div className="flex items-start gap-l">
            <Checkbox
              id="signing-acceptance"
              checked={accepted}
              onCheckedChange={(checked) => setAccepted(checked === true)}
              disabled={pending}
            />
            <Label htmlFor="signing-acceptance" className="text-body-m">
              {t(documentType === "contract" ? "accept.contract" : "accept.inspection")}
            </Label>
          </div>
          {outcome === "failed" && (
            <p role="alert" className="text-body-m text-destructive">
              {t("failed")}
            </p>
          )}
          <Button
            size="lg"
            className="w-full"
            onClick={submit}
            isPending={pending}
            disabled={!canSubmit}
          >
            {t("submit")}
          </Button>
        </CardPanel>
      </Card>

      <Dialog open={outcome === "stale"} onOpenChange={(open) => !open && setOutcome(null)}>
        <DialogPopup className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("stale.title")}</DialogTitle>
            <DialogDescription>{t("stale.description")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              onClick={() => {
                setOutcome(null);
                setAccepted(false);
                router.refresh();
              }}
            >
              {t("stale.reload")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
};
