import { Section, Text } from "@react-email/components";
import { BaseLayoutSimple } from "./base-layout-simple";
import { LOUEZ_BRAND_COLOR } from "./components/theme";
import { CtaButton, EmailHeading, EmailText, FooterNote, styles } from "./components";
import { getEmailTranslations, type EmailLocale } from "../i18n";

export interface DigestEntry {
  number: string;
  customerName: string;
  timeLabel: string;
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
            <Text key={`${group.key}-${entry.number}`} style={entryRow}>
              <strong>{entry.timeLabel}</strong> · #{entry.number} · {entry.customerName}
            </Text>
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

const entryRow = {
  ...styles.detailLabel,
  margin: "0 0 4px 0",
};

export default ReminderDigestAdminEmail;
