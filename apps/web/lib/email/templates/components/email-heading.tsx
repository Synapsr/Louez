import { Heading, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";
import type { EmailLocale } from "../../i18n";
import { StatusBadge, type EmailStatus } from "./status-badge";
import { styles } from "./theme";

interface EmailHeadingProps {
  children: ReactNode;
  /** The status pill above the title; needs the locale that names it. */
  status?: { value: EmailStatus; locale: EmailLocale };
  /** One quiet line under the title: the reservation number. */
  subtitle?: ReactNode;
}

/** The single title of an email — one per message, right under the logo. */
export function EmailHeading({ children, status, subtitle }: EmailHeadingProps) {
  if (!status && !subtitle) return <Heading style={styles.title}>{children}</Heading>;

  return (
    <Section style={block}>
      {status && <StatusBadge status={status.value} locale={status.locale} />}
      <Heading style={{ ...styles.title, margin: "0" }}>{children}</Heading>
      {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
    </Section>
  );
}

const block = {
  margin: "0 0 24px 0",
};
