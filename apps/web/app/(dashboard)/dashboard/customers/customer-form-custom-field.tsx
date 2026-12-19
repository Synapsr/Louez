"use client";

import { useState } from "react";

import { ExternalLink, Mail, Pencil, Phone } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CustomerFieldDefinition } from "@louez/types";
import { Button, Label, buttonVariants } from "@louez/ui";
import { type CustomerFieldIssueCode, formatIdentityValue } from "@louez/validations";

import { CustomerFieldControl } from "@/components/dashboard/customers/customer-field-control";
import { EmailContactPopover } from "@/components/dashboard/email-contact-popover";
import { PhoneContactPopover } from "@/components/dashboard/phone-contact-popover";
import { CopyButton } from "@/components/ui/copy-button";
import { MaskedValue } from "@/components/ui/masked-value";

import type { CustomerFormApi } from "./use-customer-form";

interface CustomerFormCustomFieldProps {
  form: CustomerFormApi;
  definition: CustomerFieldDefinition;
  /** Why the server refused the value, when it did. */
  issue?: CustomerFieldIssueCode;
  /** Record being edited, left out of the duplicate lookup; also turns on the record's read affordances. */
  customerId?: string;
}

const isWebLink = (value: string) => /^https?:\/\/\S+$/i.test(value.trim());

/**
 * One of the store's own fields in the customer form, bound to
 * `customFields.<id>`. On a record, as in prod: a sensitive value already on
 * file stays masked (reveal, copy) until « Modifier » unlocks its input, a
 * screen being often shared at a counter; a link opens, a phone number or
 * an e-mail address offers to call or write, from its label row.
 */
export const CustomerFormCustomField = ({
  form,
  definition,
  issue,
  customerId,
}: CustomerFormCustomFieldProps) => {
  const t = useTranslations("dashboard.customers.fields");
  const tCommon = useTranslations("common");
  const tPhone = useTranslations("dashboard.phoneContact");
  const tEmail = useTranslations("dashboard.emailContact");
  const isRecord = customerId !== undefined;
  const [isUnlocked, setIsUnlocked] = useState(false);

  return (
    <form.Field name={`customFields.${definition.id}`}>
      {(field) => {
        const value = field.state.value ?? "";
        const id = `custom-field-${definition.id}`;

        // A sensitive value on file: masked, until the owner asks to change it.
        if (isRecord && definition.isSensitive && value !== "" && !isUnlocked && !issue) {
          const stored = value;
          const display = definition.format
            ? formatIdentityValue(definition.format, stored)
            : stored;
          const withUnit = definition.unit ? `${display} ${definition.unit}` : display;
          return (
            <div className="flex min-w-0 flex-col gap-m">
              <Label id={`${id}-label`}>
                {definition.isRequired ? `${definition.label} *` : definition.label}
              </Label>
              <div className="flex min-h-9 min-w-0 items-center gap-xs corner-m edge-s px-l">
                <span className="min-w-0 flex-1" aria-labelledby={`${id}-label`}>
                  <MaskedValue value={withUnit} revealLabel={t("reveal")} hideLabel={t("hide")} />
                </span>
                <CopyButton value={stored} size="icon-xs" ariaLabel={t("copy")} />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={tCommon("edit")}
                  onClick={() => setIsUnlocked(true)}
                >
                  <Pencil />
                </Button>
              </div>
              {definition.helpText && (
                <p className="text-muted-foreground text-body-m">{definition.helpText}</p>
              )}
            </div>
          );
        }

        const iconButton = buttonVariants({ variant: "ghost", size: "icon-xs" });
        const trimmed = value.trim();
        const aside =
          isRecord && trimmed !== "" && !issue ? (
            definition.type === "url" && isWebLink(trimmed) ? (
              <a
                href={trimmed}
                target="_blank"
                rel="noopener noreferrer"
                className={iconButton}
                aria-label={t("openLink")}
                title={t("openLink")}
              >
                <ExternalLink />
              </a>
            ) : definition.type === "phone" ? (
              <PhoneContactPopover phone={trimmed} className={iconButton}>
                <Phone aria-hidden />
                <span className="sr-only">{tPhone("call")}</span>
              </PhoneContactPopover>
            ) : definition.type === "email" ? (
              <EmailContactPopover email={trimmed} className={iconButton}>
                <Mail aria-hidden />
                <span className="sr-only">{tEmail("default")}</span>
              </EmailContactPopover>
            ) : null
          ) : null;

        return (
          <CustomerFieldControl
            definition={definition}
            customerId={customerId}
            value={value}
            error={issue ? t(`issues.${issue}`) : undefined}
            onChange={field.handleChange}
            onBlur={field.handleBlur}
            labelAside={aside}
            autoFocus={isUnlocked}
          />
        );
      }}
    </form.Field>
  );
};
