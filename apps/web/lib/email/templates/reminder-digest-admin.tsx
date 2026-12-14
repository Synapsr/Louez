import { Section, Text } from "@react-email/components";
import { BaseLayoutSimple } from "./base-layout-simple";
import { LOUEZ_BRAND_COLOR } from "./components/theme";
import { CtaButton, EmailHeading, EmailText, FooterNote, styles } from "./components";
import type { ReservationEmailPlace } from "./components/util.reservation-email-places";
import { getEmailTranslations, type EmailLocale } from "../i18n";

export interface DigestEntry {
  number: string;
  customerName: string;
  timeLabel: string;
  /**
   * Where this leg happens (`getReservationLegPlaces`, the store's own address
   * left out): a delivery, a collection or one of the store's locations.
   */
  place?: ReservationEmailPlace | null;
}

interface ReminderDigestAdminEmailProps {
  storeName: string;
  dateLabel: string;
  pickups: DigestEntry[];
  returns: DigestEntry[];
  dashboardUrl: string;
  locale?: EmailLocale;
}

export function ReminderDigestAdminEmail({
  storeName,
  dateLabel,
  pickups,
  returns,
  dashboardUrl,
  locale = "fr",
}: ReminderDigestAdminEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.reminderDigestAdmin;

  const groups = [
    { key: "pickups", title: messages.pickupsTitle, entries: pickups },
    { key: "returns", title: messages.returnsTitle, entries: returns },
  ].filter((group) => group.entries.length > 0);

  return (
    <BaseLayoutSimple preview={messages.subject.replace("{date}", dateLabel)} locale={locale}>
      <EmailHeading>{messages.title}</EmailHeading>

      <EmailText>{messages.body.replace("{storeName}", storeName)}</EmailText>
      <EmailText bold>{dateLabel}</EmailText>

      {groups.map((group) => (
        <Section key={group.key} style={styles.card}>
          <Text style={{ ...styles.label, margin: "0 0 8px 0" }}>
            {group.title.replace("{count}", String(group.entries.length))}
          </Text>
          {group.entries.map((entry) => (
            <Section key={`${group.key}-${entry.number}`} style={entryBlock}>
              <Text style={entryRow}>
                <strong>{entry.timeLabel}</strong> · #{entry.number} · {entry.customerName}
              </Text>
              {entry.place && <Text style={placeRow}>{placeLine(entry.place, t.common)}</Text>}
            </Section>
          ))}
        </Section>
      ))}

      <CtaButton
        href={dashboardUrl}
        label={messages.viewCalendar}
        primaryColor={LOUEZ_BRAND_COLOR}
      />

      <FooterNote>{messages.connectToManage}</FooterNote>
    </BaseLayoutSimple>
  );
}

type CommonMessages = ReturnType<typeof getEmailTranslations>["common"];

/** One line: the leg at the customer's address by its kind, a location by its name. */
const placeLine = ({ kind, name, address }: ReservationEmailPlace, tc: CommonMessages) => {
  const where = [name, address].filter(Boolean).join(", ");
  if (kind === "delivery") return `${tc.legs.delivery} · ${where}`;
  if (kind === "collection") return `${tc.legs.collection} · ${where}`;
  return where;
};

const entryBlock = {
  margin: "0 0 8px 0",
};

const entryRow = {
  ...styles.detailLabel,
  margin: "0",
};

const placeRow = {
  ...styles.small,
  margin: "0",
};

export default ReminderDigestAdminEmail;
