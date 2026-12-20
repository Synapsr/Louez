import { Section } from "@react-email/components";
import type { ReactNode } from "react";
import { styles } from "./theme";

/**
 * The one aside of a message, on a soft grey block: a second step with its
 * own button (sign the contract), set apart from the main call to action.
 */
export function Callout({ children }: { children: ReactNode }) {
  return <Section style={styles.box}>{children}</Section>;
}
