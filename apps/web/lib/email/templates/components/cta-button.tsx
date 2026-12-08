import { Section } from "@react-email/components";
import { getContrastColorHex } from "@/lib/utils/colors";
import { DEFAULT_PRIMARY_COLOR, emailTheme } from "./theme";

interface CtaButtonProps {
  href: string;
  label: string;
  primaryColor?: string;
}

const PADDING = "12px 20px";

/**
 * The email's one call to action — the only place button styling lives.
 *
 * A padded table cell, not a padded link alone: Outlook on Windows (Word's
 * engine) drops a link's padding, so the cell carries the colour (`bgcolor`)
 * and Outlook's own padding (`mso-padding-alt`). Every other client ignores
 * `mso-padding-alt` and pads the link, so the whole button stays clickable.
 */
export function CtaButton({ href, label, primaryColor = DEFAULT_PRIMARY_COLOR }: CtaButtonProps) {
  const textColor = getContrastColorHex(primaryColor);
  // React's `<td>` type omits `bgcolor`, the attribute Outlook paints a cell from,
  // and its style type omits `mso-padding-alt`.
  const cellColor = { bgcolor: primaryColor };
  const cellStyle = {
    backgroundColor: primaryColor,
    borderRadius: emailTheme.radius.button,
    msoPaddingAlt: PADDING,
  };

  return (
    <Section style={ctaSection}>
      <table role="presentation" border={0} cellPadding={0} cellSpacing={0} style={buttonTable}>
        <tbody>
          <tr>
            <td align="center" {...cellColor} style={cellStyle}>
              <a
                href={href}
                target="_blank"
                style={{
                  ...linkStyle,
                  backgroundColor: primaryColor,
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

const buttonTable = {
  borderCollapse: "separate" as const,
};

const linkStyle = {
  display: "inline-block",
  padding: PADDING,
  fontSize: "14px",
  lineHeight: "20px",
  fontWeight: "600",
  textDecoration: "none",
  textAlign: "center" as const,
};
