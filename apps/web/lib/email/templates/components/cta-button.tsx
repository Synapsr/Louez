import { Section } from "@react-email/components";
import { getContrastColorHex } from "@/lib/utils/colors";
import { DEFAULT_PRIMARY_COLOR, emailTheme } from "./theme";

interface CtaButtonProps {
  href: string;
  label: string;
  primaryColor?: string;
  /** `outline` for a second action: white, a grey edge, ink text. */
  variant?: "primary" | "outline";
  /** Inside a block, where the text above already gives the air. */
  compact?: boolean;
}

const PADDING = "12px 22px";

/**
 * A call to action — the only place button styling lives. A full-width pill,
 * as the storefront's buttons are on a phone, with the store's colour.
 *
 * A padded table cell, not a padded link alone: Outlook on Windows (Word's
 * engine) drops a link's padding, so the cell carries the colour (`bgcolor`)
 * and Outlook's own padding (`mso-padding-alt`). Every other client ignores
 * `mso-padding-alt` and pads the link, so the whole button stays clickable.
 */
export function CtaButton({
  href,
  label,
  primaryColor = DEFAULT_PRIMARY_COLOR,
  variant = "primary",
  compact = false,
}: CtaButtonProps) {
  const outline = variant === "outline";
  const background = outline ? emailTheme.colors.card : primaryColor;
  const textColor = outline ? emailTheme.colors.ink : getContrastColorHex(primaryColor);
  const border = outline ? `1px solid ${emailTheme.colors.border}` : undefined;
  // React's `<td>` type omits `bgcolor`, the attribute Outlook paints a cell from,
  // and its style type omits `mso-padding-alt`.
  const cellColor = { bgcolor: background };
  const cellStyle = {
    backgroundColor: background,
    borderRadius: emailTheme.radius.button,
    border,
    msoPaddingAlt: PADDING,
  };

  return (
    <Section style={compact ? compactSection : ctaSection}>
      <table
        role="presentation"
        width="100%"
        border={0}
        cellPadding={0}
        cellSpacing={0}
        style={buttonTable}
      >
        <tbody>
          <tr>
            <td align="center" {...cellColor} style={cellStyle}>
              <a
                href={href}
                target="_blank"
                style={{
                  ...linkStyle,
                  backgroundColor: background,
                  color: textColor,
                  borderRadius: emailTheme.radius.button,
                }}
              >
                {label}
              </a>
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

const ctaSection = {
  margin: "28px 0",
};

const compactSection = {
  margin: "16px 0 0 0",
};

const buttonTable = {
  borderCollapse: "separate" as const,
};

const linkStyle = {
  display: "block",
  padding: PADDING,
  fontSize: "15px",
  lineHeight: "20px",
  fontWeight: "500",
  textDecoration: "none",
  textAlign: "center" as const,
};
