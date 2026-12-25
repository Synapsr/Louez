import { Column, Img, Row, Section, Text } from "@react-email/components";
import { emailTheme, styles } from "./theme";

export interface ItemsTableTotal {
  label: string;
  /** Signed: a discount is negative. */
  amount: number;
  /** Shown in place of the amount: a delivery that costs nothing is "Free". */
  value?: string;
  /** `strong` for the one total, `subtle` for what that total includes. */
  tone?: "strong" | "subtle";
}

/** One reserved product as an email lists it. */
export interface EmailItem {
  name: string;
  quantity: number;
  totalPrice: number;
  /** The product's first photo, absolute; the row keeps its place without one. */
  imageUrl?: string | null;
}

interface ItemsTableProps {
  items: EmailItem[];
  /** Subtotal / discount / delivery / tax / total / deposit… expressed uniformly as rows. */
  totals: ItemsTableTotal[];
  formatCurrency: (amount: number) => string;
  /** The `common.quantity` message, with its `{quantity}` placeholder. */
  quantityLabel: string;
}

const THUMB_WIDTH = 56;
const THUMB_HEIGHT = 42;

/**
 * The reserved products and their totals, set on the page under a rule: a
 * 4:3 photo when the products have one, as on the storefront, the name over
 * its quantity, the price on the right, then the totals.
 */
export function ItemsTable({ items, totals, formatCurrency, quantityLabel }: ItemsTableProps) {
  const withPhotos = items.some((item) => item.imageUrl);

  return (
    <Section style={styles.card}>
      {items.map((item, index) => (
        <Row key={index} style={itemRow}>
          {withPhotos && (
            <Column style={thumbCell}>
              {item.imageUrl ? (
                <Img
                  src={item.imageUrl}
                  alt=""
                  width={THUMB_WIDTH}
                  height={THUMB_HEIGHT}
                  style={thumb}
                />
              ) : (
                <div style={thumbPlaceholder} />
              )}
            </Column>
          )}
          <Column>
            <Text style={itemName}>{item.name}</Text>
            <Text style={itemQuantity}>
              {quantityLabel.replace("{quantity}", String(item.quantity))}
            </Text>
          </Column>
          <Column align="right" style={priceCell}>
            <Text style={itemPrice}>{formatCurrency(item.totalPrice)}</Text>
          </Column>
        </Row>
      ))}

      <Section style={totalsBlock}>
        {totals.map((total, index) => (
          <Row key={total.label} style={totalRow}>
            <Column style={total.tone === "strong" && index > 0 ? strongCell : undefined}>
              <Text style={LABEL_STYLES[total.tone ?? "default"]}>{total.label}</Text>
            </Column>
            <Column
              align="right"
              style={total.tone === "strong" && index > 0 ? strongCell : undefined}
            >
              <Text style={AMOUNT_STYLES[total.tone ?? "default"]}>
                {total.value ?? formatCurrency(total.amount)}
              </Text>
            </Column>
          </Row>
        ))}
      </Section>
    </Section>
  );
}

const itemRow = {
  margin: "0 0 12px 0",
};

const thumbCell = {
  width: `${THUMB_WIDTH + 12}px`,
  verticalAlign: "middle" as const,
};

const thumb = {
  display: "block",
  width: `${THUMB_WIDTH}px`,
  height: `${THUMB_HEIGHT}px`,
  objectFit: "cover" as const,
  borderRadius: emailTheme.radius.thumbnail,
  backgroundColor: emailTheme.colors.bgSubtle,
};

const thumbPlaceholder = {
  width: `${THUMB_WIDTH}px`,
  height: `${THUMB_HEIGHT}px`,
  borderRadius: emailTheme.radius.thumbnail,
  backgroundColor: emailTheme.colors.bgSubtle,
};

const priceCell = {
  verticalAlign: "middle" as const,
  paddingLeft: "12px",
};

const itemName = {
  fontSize: "15px",
  lineHeight: "20px",
  fontWeight: "500",
  color: emailTheme.colors.ink,
  margin: "0",
};

const itemQuantity = {
  fontSize: "13px",
  lineHeight: "18px",
  color: emailTheme.colors.muted,
  margin: "0",
};

const itemPrice = {
  fontSize: "15px",
  lineHeight: "20px",
  color: emailTheme.colors.ink,
  fontVariantNumeric: "tabular-nums" as const,
  whiteSpace: "nowrap" as const,
  margin: "0",
};

const totalsBlock = {
  borderTop: `1px solid ${emailTheme.colors.border}`,
  padding: "12px 0 0 0",
  margin: "8px 0 0 0",
};

const totalRow = {
  margin: "0 0 4px 0",
};

/** The total opens its own band under the lines it adds up: a rule above, a little air. */
const strongCell = {
  borderTop: `1px solid ${emailTheme.colors.border}`,
  paddingTop: "10px",
};

const lineLabel = {
  fontSize: "14px",
  lineHeight: "20px",
  color: emailTheme.colors.body,
  margin: "0",
};

const lineAmount = {
  ...lineLabel,
  color: emailTheme.colors.ink,
  fontVariantNumeric: "tabular-nums" as const,
  whiteSpace: "nowrap" as const,
};

const totalLabelBold = {
  fontSize: "16px",
  lineHeight: "24px",
  fontWeight: "600" as const,
  color: emailTheme.colors.ink,
  margin: "0",
};

const totalAmountBold = {
  ...totalLabelBold,
  fontVariantNumeric: "tabular-nums" as const,
  whiteSpace: "nowrap" as const,
};

/** What the total includes reads smaller and quieter, so nobody adds it on top. */
const subtleLabel = {
  ...lineLabel,
  fontSize: "13px",
  lineHeight: "18px",
  color: emailTheme.colors.muted,
};

const subtleAmount = {
  ...lineAmount,
  fontSize: "13px",
  lineHeight: "18px",
  color: emailTheme.colors.muted,
};

const LABEL_STYLES = { default: lineLabel, strong: totalLabelBold, subtle: subtleLabel };
const AMOUNT_STYLES = { default: lineAmount, strong: totalAmountBold, subtle: subtleAmount };
