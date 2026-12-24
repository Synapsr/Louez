"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { SignedDocumentType } from "@louez/db/schema";
import {
  Button,
  Checkbox,
  Input,
  Label,
  Popover,
  PopoverDescription,
  PopoverPopup,
  PopoverTrigger,
  Separator,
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
  summary: SigningSummary;
}

/**
 * The customer reads the document (its summary here, the PDF a tap away),
 * writes their name, signs on the pad and confirms. Full screen on a phone or a
 * tablet, in portrait or landscape; the language is theirs to choose.
 */
export const SigningScreen = ({ path, locale, documentType, summary }: SigningScreenProps) => {
  const t = useTranslations("signing");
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
    submission.mutate({ signerName: signerName.trim(), signature, locale });
  };

  // Changed or not rendered, the document signs nothing more on this link.
  if (outcome && outcome !== "failed") return <SigningClosed reason={outcome} />;

  return (
    <div className="space-y-xxl">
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

      <section className="space-y-xl">
        <div className="space-y-xs">
          <div className="flex items-center gap-s">
            <h1 className="min-w-0 text-body-xl font-heavy">{t(`documents.${documentType}`)}</h1>
            <Popover>
              <PopoverTrigger
                render={<Button variant="ghost" size="icon-sm" aria-label={t("helpLabel")} />}
              >
                <HelpCircleIcon />
              </PopoverTrigger>
              <PopoverPopup className="max-w-xs">
                <PopoverDescription>{t("help")}</PopoverDescription>
              </PopoverPopup>
            </Popover>
          </div>
          <p className="text-body-m text-muted-foreground">
            {t("reservation", { number: summary.reservationNumber })}
          </p>
        </div>
        <SigningSummaryList summary={summary} />
        <Button
          variant="outline"
          className="w-full"
          render={<a href={`${path}/document?lang=${locale}`} target="_blank" rel="noreferrer" />}
        >
          <FileTextIcon data-slot="icon" />
          {t("readDocument")}
        </Button>
      </section>

      <Separator />

      <section className="space-y-xl">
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
      </section>
    </div>
  );
};
