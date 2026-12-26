"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { CAPTURE_PROOF_MAX_BYTES, CAPTURE_PROOF_TYPES } from "@louez/validations";
import { Input } from "@louez/ui";
import { Field, FieldDescription, FieldError, FieldLabel } from "@louez/ui/components/field";

interface CaptureProofFieldProps {
  /** Who asks for it before charging the card. */
  processorName: string;
  proof: File | null;
  onProofChange: (proof: File | null) => void;
}

const isAccepted = ({ type, size }: File): boolean =>
  size > 0 &&
  size <= CAPTURE_PROOF_MAX_BYTES &&
  CAPTURE_PROOF_TYPES.some((accepted) => accepted === type);

/** What shows the damage, for a processor that keeps nothing of a deposit without it. */
export const CaptureProofField = ({
  processorName,
  proof,
  onProofChange,
}: CaptureProofFieldProps) => {
  const t = useTranslations("dashboard.reservations.deposit");
  const tErrors = useTranslations("errors");
  const [refused, setRefused] = useState(false);

  return (
    <Field id="captureProof" invalid={refused}>
      <FieldLabel>
        {t("proof")} <span className="text-destructive">*</span>
      </FieldLabel>
      <Input
        id="captureProof"
        type="file"
        accept={CAPTURE_PROOF_TYPES.join(",")}
        aria-invalid={refused}
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          const accepted = file !== null && isAccepted(file);
          setRefused(file !== null && !accepted);
          onProofChange(accepted ? file : null);
        }}
      />
      {refused ? (
        <FieldError className="text-body-s">{tErrors("proofInvalid")}</FieldError>
      ) : (
        !proof && (
          <FieldDescription>{t("proofHint", { processor: processorName })}</FieldDescription>
        )
      )}
    </Field>
  );
};
