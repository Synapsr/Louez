// The shared UI package loads with the classic JSX runtime: the DOM setup gives it React.
import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { test } from "node:test";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import messages from "@/messages/fr.json";

import { PartialReturnLineRow } from "./partial-return-line-row";
import type { LineReturnState } from "./util.partial-returns";

// A unit ticked as coming back may go into maintenance only where the store
// may take it out of service: never from a test reservation.

const line: LineReturnState = {
  id: "line_bikes",
  name: "Vélo",
  quantity: 2,
  returnable: true,
  returned: 0,
  outstanding: 2,
  unitsOut: [
    { productUnitId: "unit_b1", identifier: "B1" },
    { productUnitId: "unit_b2", identifier: "B2" },
  ],
  unitsBack: [],
  bulkOut: 0,
};

const render = (maintenanceAllowed: boolean) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="fr" timeZone="Europe/Paris" messages={messages}>
      <PartialReturnLineRow
        line={line}
        bulk={0}
        selectedUnitIds={["unit_b1"]}
        maintenanceUnitIds={[]}
        maintenanceAllowed={maintenanceAllowed}
        disabled={false}
        onBulkChange={() => {}}
        onUnitChange={() => {}}
        onMaintenanceChange={() => {}}
      />
    </NextIntlClientProvider>,
  );

test("a unit coming back may go into maintenance where the store may take it out of service", () => {
  assert.match(render(true), /Endommagé : mettre en maintenance/);
});

test("no maintenance is offered otherwise: a test reservation, or no right on the units", () => {
  const html = render(false);
  assert.match(html, /B1/);
  assert.doesNotMatch(html, /Endommagé : mettre en maintenance/);
});
