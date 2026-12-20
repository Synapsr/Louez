import { Section, Text } from "@react-email/components";
import { DEFAULT_PRIMARY_COLOR, emailTheme } from "./theme";

interface StoreNoteProps {
  message?: string | null;
  /** The rule beside the note takes the store's colour: the store's own words. */
  primaryColor?: string;
}

/**
 * Words the store wrote itself, apart from the template's own copy: the
 * message set in the notification settings, or the note typed when sending
 * the email by hand from the dashboard. A rule in the store's colour sets it
 * off, so the customer reads it as a personal word rather than as part of
 * the automated wording.
 */
export function StoreNote({ message, primaryColor = DEFAULT_PRIMARY_COLOR }: StoreNoteProps) {
  if (!message?.trim()) return null;

  return (
    <Section style={{ ...noteBox, borderLeft: `3px solid ${primaryColor}` }}>
      <Text style={noteText}>{message}</Text>
    </Section>
  );
}

const noteBox = {
  padding: "2px 0 2px 14px",
  margin: "4px 0 16px 0",
};

const noteText = {
  fontSize: "15px",
  lineHeight: "24px",
  color: emailTheme.colors.body,
  margin: "0",
  whiteSpace: "pre-line" as const,
};
