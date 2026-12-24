import assert from "node:assert/strict";
import { test } from "node:test";
import { render } from "@react-email/render";

import { ReminderReturnEmail } from "./reminder-return";

test("uses the actual return date instead of a relative day in the French reminder", async () => {
  const html = await render(
    ReminderReturnEmail({
      storeName: "VELO RIBINE",
      storeTimezone: "Europe/Paris",
      customerFirstName: "Tristan",
      reservationNumber: "R2604-9070",
      endDate: new Date("2026-07-13T15:00:00.000Z"),
      locale: "fr",
    }),
  );

  assert.match(html, /Rappel : retour de votre matériel le lundi 13 juillet 2026 à 17:00/);
  assert.match(html, /Le retour du matériel est prévu le lundi 13 juillet 2026 à 17:00\./);
  assert.doesNotMatch(html, /aujourd'hui/);
});

test("says 9 AM for a 9 AM return in Los Angeles", async () => {
  const html = await render(
    ReminderReturnEmail({
      storeName: "Bay Kayaks",
      storeTimezone: "America/Los_Angeles",
      customerFirstName: "Ada",
      reservationNumber: "R2608-0001",
      endDate: new Date("2026-08-15T16:00:00.000Z"),
      locale: "en",
    }),
  );

  assert.match(html, /Saturday, August 15, 2026 at 9:00\sAM/);
});
