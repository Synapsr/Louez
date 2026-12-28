import { Fragment } from "react";
import type { EmailCustomContent } from "@louez/types";
import { BaseLayout } from "./base-layout";
import {
  EmailHeading,
  EmailText,
  InfoCard,
  InfoCardItem,
  Signature,
  StoreNote,
  resolveCustomContent,
} from "./components";
import { getEmailTranslations, getDateFormatPatterns, type EmailLocale } from "../i18n";
import { formatEmailDateInStoreTimezone, getStoreTimezoneLabel } from "../date-time";

/** A line of the receipt: the product, how many, and its tracked units by identifier. */
export interface PartialReturnEmailLine {
  name: string;
  quantity: number;
  units?: string[];
}

interface PartialReturnEmailProps {
  storeName: string;
  logoUrl?: string | null;
  primaryColor?: string;
  storeAddress?: string | null;
  storeEmail?: string | null;
  storePhone?: string | null;
  storeTimezone?: string | null;
  storeCountry?: string | null;
  customerFirstName: string;
  reservationNumber: string;
  /** When the items came back. */
  returnedAt: Date;
  /** What came back with this return. */
  returned: PartialReturnEmailLine[];
  /** What is still out after it. */
  stillOut: PartialReturnEmailLine[];
  /** When what is still out is due back. */
  endDate: Date;
  /** A deposit is held until everything is back. */
  depositHeld: boolean;
  /** The return charged a late fee: the price is not said unchanged. */
  lateFeeCharged?: boolean;
  /** The store's own subject, greeting and message (notification settings). */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
}

/**
 * The customer's receipt of a partial return: what came back and when, what
 * is still out and until when, in the store's time zone. The rental's amount
 * does not change, unless the return is charged a late fee, and a deposit
 * stays held until everything is back.
 */
export function PartialReturnEmail({
  storeName,
  logoUrl,
  primaryColor,
  storeAddress,
  storeEmail,
  storePhone,
  storeTimezone,
  storeCountry,
  customerFirstName,
  reservationNumber,
  returnedAt,
  returned,
  stillOut,
  endDate,
  depositHeld,
  lateFeeCharged = false,
  customContent,
  locale = "fr",
}: PartialReturnEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.partialReturn;
  const tc = t.common;
  const datePatterns = getDateFormatPatterns(locale);
  const timezoneLine = tc.timezone.replace(
    "{timezone}",
    getStoreTimezoneLabel(returnedAt, storeTimezone, storeCountry),
  );

  const formatDate = (date: Date) =>
    formatEmailDateInStoreTimezone(date, locale, datePatterns.full, storeTimezone, storeCountry);

  const { greeting, message, signature } = resolveCustomContent(
    customContent,
    {
      greeting: tc.greeting,
      signature: `${tc.regards}\n${tc.team.replace("{storeName}", storeName)}`,
    },
    { name: customerFirstName, number: reservationNumber },
  );

  const lines = (entries: PartialReturnEmailLine[]) =>
    entries.map((entry, index) => (
      <Fragment key={index}>
        {index > 0 && <br />}
        {entry.name}
        {entry.quantity > 1 ? ` × ${entry.quantity}` : ""}
        {entry.units && entry.units.length > 0 ? ` (${entry.units.join(", ")})` : ""}
      </Fragment>
    ));

  return (
    <BaseLayout
      preview={
        customContent?.subject?.replace("{number}", reservationNumber) ||
        getPartialReturnEmailSubject(locale, reservationNumber, storeName)
      }
      storeName={storeName}
      logoUrl={logoUrl}
      primaryColor={primaryColor}
      storeEmail={storeEmail}
      storePhone={storePhone}
      storeAddress={storeAddress}
      locale={locale}
    >
      <EmailHeading
        status={{ value: "ongoing", locale }}
        subtitle={tc.reservationNumber.replace("{number}", reservationNumber)}
      >
        {messages.title}
      </EmailHeading>

      <EmailText>{greeting}</EmailText>

      <EmailText>{messages.body.replace("{number}", reservationNumber)}</EmailText>

      <StoreNote message={message} primaryColor={primaryColor} />

      <InfoCard label={messages.returnedNowLabel} value={lines(returned)}>
        <InfoCardItem label={messages.returnedAtLabel} value={formatDate(returnedAt)} />
      </InfoCard>

      {stillOut.length > 0 ? (
        <InfoCard label={messages.stillOutLabel} value={lines(stillOut)} footnote={timezoneLine}>
          <InfoCardItem label={messages.dueBackLabel} value={formatDate(endDate)} />
        </InfoCard>
      ) : (
        <EmailText>{messages.nothingStillOut}</EmailText>
      )}

      {!lateFeeCharged && <EmailText>{messages.priceUnchanged}</EmailText>}

      {depositHeld && <EmailText>{messages.depositHeld}</EmailText>}

      <EmailText>{messages.contactForQuestions}</EmailText>

      {(storeEmail || storePhone) && (
        <InfoCard
          label={tc.contactUs}
          value={
            <>
              {storeEmail}
              {storeEmail && storePhone && <br />}
              {storePhone}
            </>
          }
        />
      )}

      <Signature text={signature} />
    </BaseLayout>
  );
}

/** The receipt's subject, in the customer's language. */
export function getPartialReturnEmailSubject(
  locale: EmailLocale,
  reservationNumber: string,
  storeName: string,
): string {
  return getEmailTranslations(locale)
    .partialReturn.subject.replace("{number}", reservationNumber)
    .replace("{storeName}", storeName);
}

export default PartialReturnEmail;
