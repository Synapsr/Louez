import type { CSSProperties } from "react";

/**
 * Design tokens shared by every email Louez sends, whether the sender is a
 * store (BaseLayout in the app) or the platform itself (BaseLayoutSimple).
 * They follow Louez's art direction (docs/design/DA.md): black and white on
 * a warm stone, the ink #100e0b, 16 px blocks and pill buttons. A store's
 * primary color only ever reaches the CTA button and the rule beside the
 * store's own words, so any palette sits well on the same quiet shell. Solid
 * colours only: an email client that forces a dark mode recolours them whole,
 * which keeps every pair readable.
 */
export const DEFAULT_PRIMARY_COLOR = "#0066FF";
/** Louez's own colour is its ink: its buttons are black pills, as in the dashboard. */
export const LOUEZ_BRAND_COLOR = "#100e0b";

export const emailTheme = {
  colors: {
    // The stone neutrals of the DA (Graphical's neutral-10, 9, 8, 7, 3 and 1).
    ink: "#100e0b",
    body: "#373532",
    // Muted and faint are text colours (labels, footers, legal lines, the time zone
    // line) and often sit on bgSubtle: both must reach 4.5:1 there (WCAG AA). The
    // stone #6e6b68 gives 4.7:1 on bgSubtle and 5.3:1 on white; the paler neutral-5
    // (#888682, 3.6:1) is too light for text, so faint reads apart by size, not grey.
    muted: "#6e6b68",
    faint: "#6e6b68",
    border: "#e4e1dd",
    bgSubtle: "#f3f1ed",
    card: "#ffffff",
  },
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Ubuntu, sans-serif',
  /**
   * The emails Louez sends in its own name set Inter, its typeface, where the
   * client loads web fonts (Apple Mail, iOS); the others keep the system face.
   */
  louezFontFamily:
    'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Ubuntu, sans-serif',
  radius: {
    block: "16px",
    button: "999px",
    thumbnail: "8px",
  },
} as const;

const { colors } = emailTheme;

/** Content primitives: the title, paragraphs, labels and blocks of the message. */
export const styles = {
  title: {
    fontSize: "28px",
    lineHeight: "34px",
    fontWeight: "500",
    letterSpacing: "-0.022em",
    color: colors.ink,
    margin: "0 0 20px 0",
  },
  /** The line under the title (the reservation number). */
  subtitle: {
    fontSize: "14px",
    lineHeight: "20px",
    color: colors.muted,
    margin: "6px 0 0 0",
  },
  paragraph: {
    fontSize: "15px",
    lineHeight: "24px",
    color: colors.body,
    margin: "0 0 14px 0",
  },
  small: {
    fontSize: "13px",
    lineHeight: "20px",
    color: colors.muted,
    margin: "0 0 8px 0",
  },
  label: {
    fontSize: "12px",
    lineHeight: "16px",
    color: colors.muted,
    margin: "0 0 4px 0",
  },
  value: {
    fontSize: "15px",
    lineHeight: "22px",
    fontWeight: "600",
    color: colors.ink,
    margin: "0",
  },
  amount: {
    fontSize: "22px",
    lineHeight: "28px",
    fontWeight: "600",
    letterSpacing: "-0.02em",
    color: colors.ink,
    margin: "0",
  },
  /**
   * A group of facts (dates, places, amounts) set on the page between rules,
   * not in a card: the hairline above separates it from the text.
   */
  card: {
    borderTop: `1px solid ${colors.border}`,
    padding: "20px 0 0 0",
    margin: "24px 0",
  },
  /** A soft grey block, for the one aside of a message (a second action, a code). */
  box: {
    backgroundColor: colors.bgSubtle,
    borderRadius: emailTheme.radius.block,
    padding: "20px 22px",
    margin: "24px 0",
  },
  hr: {
    borderColor: colors.border,
    borderWidth: "1px 0 0 0",
    margin: "16px 0",
  },
  detailLabel: {
    fontSize: "14px",
    lineHeight: "22px",
    color: colors.body,
    margin: "0",
  },
  /**
   * A one-time code: big tabular digits on a soft block, no monospace. The
   * digits stay one run of text (the spacing is CSS) so Gmail and iOS spot the
   * code and offer to copy or fill it, and a tap selects it whole.
   */
  code: {
    userSelect: "all",
    WebkitUserSelect: "all",
    display: "inline-block",
    fontSize: "32px",
    lineHeight: "40px",
    fontWeight: "700",
    letterSpacing: "0.25em",
    fontVariantNumeric: "tabular-nums",
    color: colors.ink,
    backgroundColor: colors.bgSubtle,
    borderRadius: emailTheme.radius.block,
    padding: "14px 20px 14px 28px",
    margin: "0",
  },
  /** The CTA button minus its colours: spread it, then set backgroundColor and color. */
  button: {
    display: "inline-block",
    borderRadius: emailTheme.radius.button,
    fontSize: "15px",
    lineHeight: "20px",
    fontWeight: "500",
    textDecoration: "none",
    textAlign: "center",
    padding: "12px 22px",
  },
  ctaSection: {
    margin: "28px 0",
  },
} satisfies Record<string, CSSProperties>;

/**
 * The shell: a letter on a white page. The logo on the left with air under
 * it, a narrow column, and a quiet footer under a hairline, aligned with it.
 */
export const shell = {
  body: {
    backgroundColor: colors.card,
    fontFamily: emailTheme.fontFamily,
    margin: "0",
    padding: "0",
  },
  page: {
    padding: "36px 16px 0",
  },
  container: {
    margin: "0 auto",
    maxWidth: "520px",
  },
  header: {
    padding: "0 0 36px",
    textAlign: "left",
  },
  logo: {
    display: "block",
    margin: "0",
    maxHeight: "32px",
    maxWidth: "180px",
    objectFit: "contain",
  },
  /** The Louez name beside its icon, set as text so a forced dark mode recolours it. */
  louezName: {
    fontSize: "20px",
    lineHeight: "24px",
    fontWeight: "600",
    letterSpacing: "-0.022em",
    color: colors.ink,
    margin: "0",
  },
  wordmark: {
    fontSize: "18px",
    lineHeight: "32px",
    fontWeight: "700",
    letterSpacing: "-0.02em",
    color: colors.ink,
    margin: "0",
    textAlign: "left",
  },
  content: {
    padding: "0 0 44px",
  },
  /** The footer: on the same white page, under a hairline, aligned with the header. */
  footer: {
    borderTop: `1px solid ${colors.border}`,
    padding: "28px 0 48px",
  },
  /** Who sent it: the store's name, or the Louez mark. */
  footerName: {
    fontSize: "15px",
    lineHeight: "18px",
    fontWeight: "600",
    letterSpacing: "-0.022em",
    color: colors.ink,
    margin: "0",
  },
  footerContact: {
    fontSize: "13px",
    lineHeight: "20px",
    color: colors.muted,
    margin: "4px 0 0 0",
  },
  /** Why the email came. */
  footerText: {
    fontSize: "12px",
    lineHeight: "18px",
    color: colors.muted,
    margin: "14px 0 0 0",
  },
  /** The last line: the copyright, or who powers the store. */
  footerLegal: {
    fontSize: "12px",
    lineHeight: "18px",
    color: colors.muted,
    margin: "6px 0 0 0",
  },
  // In ink, the link stands apart from the muted text around it (3.6:1, enough
  // without an underline). Kept on one line, so a phone number or an address never
  // breaks in two on a phone.
  footerLink: {
    color: colors.ink,
    textDecoration: "none",
    whiteSpace: "nowrap",
  },
} satisfies Record<string, CSSProperties>;
