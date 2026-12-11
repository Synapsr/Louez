import { Column, Hr, Row, Section, Text } from "@react-email/components";
import { emailTheme, styles } from "./theme";

export interface ItemsTableTotal {
  label: string;
  /** Signed: a discount is negative. */
  amount: number;
  /** `strong` for the one total, `subtle` for what that total includes. */
  tone?: "strong" | "subtle";
}

interface ItemsTableProps {
  items: { name: string; quantity: number; totalPrice: number }[];
  /** Subtotal / discount / delivery / tax / total / deposit… expressed uniformly as rows. */
  totals: ItemsTableTotal[];
  formatCurrency: (amount: number) => string;
}

/** The reserved products and their totals, as a quiet two-column list. */
export function ItemsTable({ items, totals, formatCurrency }: ItemsTableProps) {
  return (
    <Section style={{ margin: "24px 0" }}>
      {items.map((item, index) => (
        <Row key={index} style={itemRow}>
          <Column>
            <Text style={itemName}>
              {item.name}
              {item.quantity > 1 ? ` × ${item.quantity}` : ""}
            </Text>
          </Column>
          <Column align="right">
            <Text style={itemPrice}>{formatCurrency(item.totalPrice)}</Text>
          </Column>
        </Row>
      ))}

      <Hr style={styles.hr} />

      {totals.map((total) => (
        <Row key={total.label} style={itemRow}>
          <Column>
            <Text style={LABEL_STYLES[total.tone ?? "default"]}>{total.label}</Text>
          </Column>
          <Column align="right">
            <Text style={AMOUNT_STYLES[total.tone ?? "default"]}>
              {formatCurrency(total.amount)}
            </Text>
          </Column>
        </Row>
      ))}
    </Section>
  );
}

const itemRow = {
  marginBottom: "6px",
};

const itemName = {
  fontSize: "14px",
  lineHeight: "20px",
  color: emailTheme.colors.body,
  margin: "0",
};

const itemPrice = {
  fontSize: "14px",
  lineHeight: "20px",
  color: emailTheme.colors.ink,
  fontVariantNumeric: "tabular-nums" as const,
  margin: "0",
};

const totalLabelBold = {
  fontSize: "15px",
  lineHeight: "24px",
  fontWeight: "600" as const,
  color: emailTheme.colors.ink,
  margin: "0",
};

const totalAmountBold = {
  fontSize: "17px",
  lineHeight: "24px",
  fontWeight: "700" as const,
  letterSpacing: "-0.01em",
  color: emailTheme.colors.ink,
  fontVariantNumeric: "tabular-nums" as const,
  margin: "0",
};

/** What the total includes reads smaller and quieter, so nobody adds it on top. */
const subtleLabel = {
  ...itemName,
  fontSize: "13px",
  color: emailTheme.colors.muted,
  paddingLeft: "12px",
};

const subtleAmount = {
  ...itemPrice,
  fontSize: "13px",
  color: emailTheme.colors.muted,
};

const LABEL_STYLES = { default: itemName, strong: totalLabelBold, subtle: subtleLabel };
const AMOUNT_STYLES = { default: itemPrice, strong: totalAmountBold, subtle: subtleAmount };
