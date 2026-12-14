import { getEmailTranslations, type EmailLocale } from "../../i18n";
import { emailTheme } from "./theme";

/** Where a reservation or its payment stands, as the storefront names it. */
export type EmailStatus =
  | "pending"
  | "confirmed"
  | "ongoing"
  | "completed"
  | "cancelled"
  | "rejected"
  | "quote"
  | "paid"
  | "paymentDue"
  | "paymentFailed";

/** The dot of each status: the storefront's status colours, solid. */
const DOT_COLORS: Record<EmailStatus, string> = {
  pending: "#f59e0b",
  confirmed: "#10b981",
  ongoing: "#3b82f6",
  completed: "#a3a3a3",
  cancelled: "#ef4444",
  rejected: "#ef4444",
  quote: "#8b5cf6",
  paid: "#10b981",
  paymentDue: "#f59e0b",
  paymentFailed: "#ef4444",
};

interface StatusBadgeProps {
  status: EmailStatus;
  locale: EmailLocale;
}

/**
 * The storefront's status pill: grey, ink label, a coloured dot. The label
 * says the status; the dot only helps to spot it.
 */
export function StatusBadge({ status, locale }: StatusBadgeProps) {
  const label = getEmailTranslations(locale).status[status];

  return (
    <table role="presentation" border={0} cellPadding={0} cellSpacing={0} style={badgeTable}>
      <tbody>
        <tr>
          <td style={pill}>
            <span style={{ ...dot, backgroundColor: DOT_COLORS[status] }} />
            {label}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

const badgeTable = {
  margin: "0 0 16px 0",
  borderCollapse: "separate" as const,
};

const pill = {
  backgroundColor: emailTheme.colors.bgSubtle,
  borderRadius: "999px",
  padding: "3px 10px 3px 9px",
  fontSize: "12px",
  lineHeight: "16px",
  fontWeight: "500",
  color: emailTheme.colors.ink,
  whiteSpace: "nowrap" as const,
};

const dot = {
  display: "inline-block",
  width: "6px",
  height: "6px",
  borderRadius: "6px",
  verticalAlign: "middle",
  margin: "-2px 6px 0 0",
};
