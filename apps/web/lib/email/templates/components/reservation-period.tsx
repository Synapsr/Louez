import { Column, Row, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";

import { formatEmailDateInStoreTimezone, getStoreTimezoneLabel } from "../../date-time";
import { getDateFormatPatterns, getEmailTranslations, type EmailLocale } from "../../i18n";
import { ReservationPlaces } from "./reservation-places";
import { emailTheme, styles } from "./theme";
import type { ReservationEmailPlace } from "./util.reservation-email-places";

interface ReservationPeriodProps {
  startDate: Date;
  endDate: Date;
  locale: EmailLocale;
  storeTimezone?: string | null;
  storeCountry?: string | null;
  /** Where each leg happens (`getReservationEmailPlaces`); names the two columns. */
  places?: ReservationEmailPlace[];
  /** Extra facts under the places ({@link InfoCardItem} rows). */
  children?: ReactNode;
}

/**
 * Names the two ends of the rental after where they happen: delivery or
 * pickup, collection or return; start and end when the email names no place.
 */
const getLegLabels = (
  places: ReservationEmailPlace[],
  legs: ReturnType<typeof getEmailTranslations>["common"]["legs"],
) => {
  if (places.length === 0) return { start: legs.start, end: legs.end };
  const kinds = new Set(places.map((place) => place.kind));
  const delivered = kinds.has("delivery") || kinds.has("deliveryAndCollection");
  const collected = kinds.has("collection") || kinds.has("deliveryAndCollection");
  return {
    start: delivered ? legs.delivery : legs.pickup,
    end: collected ? legs.collection : legs.return,
  };
};

/**
 * When and where the rental happens, set on the page under a rule: the two
 * ends side by side, each its day over its time, then the places and the
 * store's timezone.
 */
export function ReservationPeriod({
  startDate,
  endDate,
  locale,
  storeTimezone,
  storeCountry,
  places = [],
  children,
}: ReservationPeriodProps) {
  const tc = getEmailTranslations(locale).common;
  const patterns = getDateFormatPatterns(locale);
  const format = (date: Date, pattern: string) =>
    formatEmailDateInStoreTimezone(date, locale, pattern, storeTimezone, storeCountry);
  const labels = getLegLabels(places, tc.legs);
  const timezone = tc.timezone.replace(
    "{timezone}",
    getStoreTimezoneLabel(startDate, storeTimezone, storeCountry),
  );

  const leg = (label: string, date: Date) => (
    <>
      <Text style={styles.label}>{label}</Text>
      <Text style={day}>{format(date, patterns.day)}</Text>
      <Text style={time}>{format(date, patterns.time)}</Text>
    </>
  );

  return (
    <Section style={styles.card}>
      <Row>
        <Column style={startColumn}>{leg(labels.start, startDate)}</Column>
        <Column style={endColumn}>{leg(labels.end, endDate)}</Column>
      </Row>
      <ReservationPlaces places={places} messages={tc} quiet />
      {children}
      <Text style={timezoneLine}>{timezone}</Text>
    </Section>
  );
}

const startColumn = {
  width: "50%",
  verticalAlign: "top" as const,
  paddingRight: "12px",
};

const endColumn = {
  width: "50%",
  verticalAlign: "top" as const,
  paddingLeft: "12px",
};

const day = {
  fontSize: "15px",
  lineHeight: "22px",
  fontWeight: "600",
  color: emailTheme.colors.ink,
  margin: "0",
};

const time = {
  fontSize: "14px",
  lineHeight: "20px",
  color: emailTheme.colors.body,
  margin: "0",
};

const timezoneLine = {
  fontSize: "12px",
  lineHeight: "18px",
  color: emailTheme.colors.faint,
  margin: "14px 0 0 0",
};
