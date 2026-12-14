import { Section, Text } from "@react-email/components";
import type { ReactNode } from "react";
import { styles } from "./theme";

interface InfoCardItemProps {
  label: string;
  value: ReactNode;
  footnote?: string | null;
}

/** An extra label/value pair inside an {@link InfoCard}; `quiet` for a secondary fact. */
export function InfoCardItem({
  label,
  value,
  footnote,
  quiet = false,
}: InfoCardItemProps & { quiet?: boolean }) {
  return (
    <>
      <Text style={{ ...styles.label, margin: "14px 0 2px 0" }}>{label}</Text>
      <Text style={quiet ? quietValue : styles.value}>{value}</Text>
      {footnote && <Text style={{ ...styles.small, margin: "4px 0 0 0" }}>{footnote}</Text>}
    </>
  );
}

interface InfoCardProps extends InfoCardItemProps {
  children?: ReactNode;
}

/**
 * The email's key facts, set on the page under a rule rather than in a card:
 * a quiet label, a strong value (a date, an amount…), an optional footnote
 * and optional extra {@link InfoCardItem} rows.
 */
export function InfoCard({ label, value, footnote, children }: InfoCardProps) {
  return (
    <Section style={styles.card}>
      <Text style={{ ...styles.label, margin: "0 0 2px 0" }}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
      {footnote && <Text style={{ ...styles.small, margin: "4px 0 0 0" }}>{footnote}</Text>}
      {children}
    </Section>
  );
}

const quietValue = {
  fontSize: "14px",
  lineHeight: "20px",
  color: styles.paragraph.color,
  margin: "0",
};
