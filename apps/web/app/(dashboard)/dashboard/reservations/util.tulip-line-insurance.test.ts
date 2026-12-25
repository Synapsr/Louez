import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  isInsuranceEdited,
  isStoredLineInsured,
  resolveEditLineInsurance,
  resolveManualLineInsurance,
} from "./util.tulip-line-insurance";

describe("the Tulip insurance of a manual reservation, line by line", () => {
  const bike = { insurable: true };
  const helmet = { insurable: true };
  const lock = { insurable: false };

  test("optional mode follows each line's choice; the reservation is insured when one line is", () => {
    assert.deepEqual(
      resolveManualLineInsurance({
        mode: "optional",
        lines: [
          { ...bike, requested: true },
          { ...helmet, requested: false },
          { ...lock, requested: false },
        ],
        reservationOptIn: true,
      }),
      { flags: [true, false, false], optIn: true },
    );
    assert.deepEqual(
      resolveManualLineInsurance({
        mode: "optional",
        lines: [
          { ...bike, requested: false },
          { ...lock, requested: false },
        ],
        reservationOptIn: true,
      }),
      { flags: [false, false], optIn: false },
    );
  });

  test("a product not mapped to Tulip cannot be insured", () => {
    assert.deepEqual(
      resolveManualLineInsurance({
        mode: "optional",
        lines: [
          { ...bike, requested: true },
          { ...lock, requested: true },
        ],
        reservationOptIn: true,
      }),
      { error: "errors.tulipProductNotMapped" },
    );
  });

  test("required mode insures every insurable line, whatever was asked", () => {
    assert.deepEqual(
      resolveManualLineInsurance({
        mode: "required",
        lines: [
          { ...bike, requested: false },
          { ...lock, requested: true },
        ],
        reservationOptIn: false,
      }),
      { flags: [true, false], optIn: true },
    );
  });

  test("a client choosing for the whole reservation keeps today's reading", () => {
    assert.deepEqual(
      resolveManualLineInsurance({ mode: "optional", lines: [bike, lock], reservationOptIn: true }),
      { flags: [true, false], optIn: true },
    );
    assert.deepEqual(
      resolveManualLineInsurance({
        mode: "optional",
        lines: [bike, lock],
        reservationOptIn: false,
      }),
      { flags: [false, false], optIn: false },
    );
  });

  test("without Tulip, nothing is recorded", () => {
    assert.deepEqual(
      resolveManualLineInsurance({
        mode: "no_public",
        lines: [{ ...bike, requested: true }],
        reservationOptIn: true,
      }),
      { flags: [null], optIn: false },
    );
  });
});

describe("the Tulip insurance of an edited reservation, line by line", () => {
  test("the form's line choices are written, and only the insured lines are quoted", () => {
    assert.deepEqual(
      resolveEditLineInsurance({
        mode: "optional",
        lines: [
          { insurable: true, requested: true, stored: true },
          { insurable: true, requested: false, stored: true },
          { insurable: false, requested: false, stored: null },
        ],
        reservationOptIn: true,
      }),
      { quoted: [true, false, false], flags: [true, false, false], optIn: true },
    );
  });

  test("taking the last product out turns the reservation's insurance off", () => {
    assert.deepEqual(
      resolveEditLineInsurance({
        mode: "optional",
        lines: [{ insurable: true, requested: false, stored: true }],
        reservationOptIn: false,
      }),
      { quoted: [false], flags: [false], optIn: false },
    );
  });

  test("required mode insures every insurable line, whatever the form says", () => {
    assert.deepEqual(
      resolveEditLineInsurance({
        mode: "required",
        lines: [
          { insurable: true, requested: false },
          { insurable: false, requested: false },
        ],
        reservationOptIn: false,
      }),
      { quoted: [true, false], flags: [true, false], optIn: true },
    );
  });

  test("a line whose product is no longer mapped keeps its insurance: nothing is written, the reservation stays insured", () => {
    assert.deepEqual(
      resolveEditLineInsurance({
        mode: "optional",
        lines: [
          // Unmapped since booking: the form sends no choice for it.
          { insurable: false, stored: true },
          { insurable: true, requested: false, stored: false },
        ],
        reservationOptIn: true,
        storedReservationOptIn: true,
      }),
      { quoted: [false, false], flags: [undefined, false], optIn: true },
    );
    // A line saved before the per-line choice follows the stored reservation.
    assert.deepEqual(
      resolveEditLineInsurance({
        mode: "optional",
        lines: [
          { insurable: false, stored: null },
          { insurable: true, requested: false, stored: null },
        ],
        reservationOptIn: false,
        storedReservationOptIn: true,
      }),
      { quoted: [false, false], flags: [undefined, false], optIn: true },
    );
    // Required mode keeps it the same way.
    assert.deepEqual(
      resolveEditLineInsurance({
        mode: "required",
        lines: [
          { insurable: false, stored: true },
          { insurable: true, requested: true },
        ],
        reservationOptIn: true,
        storedReservationOptIn: true,
      }),
      { quoted: [false, true], flags: [undefined, true], optIn: true },
    );
  });

  test("an unmapped line that was not insured does not insure the reservation", () => {
    assert.deepEqual(
      resolveEditLineInsurance({
        mode: "optional",
        lines: [
          { insurable: false, stored: false },
          { insurable: true, requested: false, stored: true },
        ],
        reservationOptIn: false,
        storedReservationOptIn: true,
      }),
      { quoted: [false, false], flags: [undefined, false], optIn: false },
    );
  });

  test("a product no longer mapped to Tulip cannot be insured", () => {
    assert.deepEqual(
      resolveEditLineInsurance({
        mode: "optional",
        lines: [{ insurable: false, requested: true, stored: true }],
        reservationOptIn: true,
      }),
      { error: "errors.tulipProductNotMapped" },
    );
  });

  test("a client without line choices changes no line: one left out at creation stays out", () => {
    assert.deepEqual(
      resolveEditLineInsurance({
        mode: "optional",
        lines: [
          { insurable: true, stored: false },
          { insurable: true, stored: null },
          { insurable: true },
        ],
        reservationOptIn: true,
      }),
      { quoted: [false, true, true], flags: [undefined, undefined, undefined], optIn: undefined },
    );
  });

  test("a line saved before the choice was recorded follows the reservation", () => {
    assert.equal(isStoredLineInsured(null, true), true);
    assert.equal(isStoredLineInsured(null, null), false);
    assert.equal(isStoredLineInsured(false, true), false);
    assert.equal(isStoredLineInsured(true, false), true);
  });
});

describe("whether an edit form asks another insurance than the reservation's", () => {
  const line = (insured: boolean, stored: boolean | null, insurable = true) => ({
    insurable,
    insured,
    stored,
  });
  const edited = (
    optIn: boolean,
    storedOptIn: boolean | null,
    lines: Array<ReturnType<typeof line>>,
    mode: "optional" | "required" | "no_public" = "optional",
  ) => isInsuranceEdited({ mode, optIn, storedOptIn, lines });

  test("left as it was, a line that recorded no choice following the reservation", () => {
    assert.equal(edited(true, true, [line(true, true), line(false, false)]), false);
    assert.equal(edited(true, true, [line(true, null)]), false);
    assert.equal(edited(false, null, [line(false, null)]), false);
  });

  test("a line taken out or put in, or the whole insurance", () => {
    assert.equal(edited(true, true, [line(true, true), line(false, true)]), true);
    assert.equal(edited(true, true, [line(true, false)]), true);
    assert.equal(edited(false, true, []), true, "its period started: the save takes it off");
    assert.equal(edited(true, false, []), true);
  });

  test("a product no longer mapped, or a store without the insurer, chooses nothing", () => {
    assert.equal(edited(true, true, [line(false, true, false)]), false);
    assert.equal(edited(false, false, [line(false, true)], "no_public"), false);
  });

  test("a store that requires it insures every insurable line, whatever the form shows", () => {
    assert.equal(edited(false, true, [line(false, true)], "required"), false);
    assert.equal(edited(true, true, [line(true, false)], "required"), true);
  });
});
