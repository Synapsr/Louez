import assert from "node:assert/strict";
import test from "node:test";

import { toolTraceOf } from "./util.tool-trace";

const done = (tool: string, output: unknown) => ({
  type: `tool-${tool}`,
  state: "output-available",
  output,
});

test("reads are named once each, in the order first read", () => {
  const trace = toolTraceOf([
    { type: "step-start" },
    done("calendar_upcoming", { events: [] }),
    done("list_reservations", { reservations: [] }),
    done("get_reservation", { reservation: {} }),
    { type: "text", state: "done" },
  ]);
  assert.deepEqual(trace.reads, ["upcoming", "reservations"]);
  assert.deepEqual(trace.writes, []);
});

test("a status change names the reservation, its new status and its page", () => {
  const trace = toolTraceOf([
    done("update_reservation_status", {
      success: true,
      number: "R2611-3213",
      from: "pending",
      to: "confirmed",
      links: { dashboard: "https://app.test/dashboard/reservations/r1?store=s1" },
    }),
  ]);
  assert.deepEqual(trace.writes, [
    {
      kind: "reservationStatus",
      number: "R2611-3213",
      status: "confirmed",
      href: "https://app.test/dashboard/reservations/r1?store=s1",
    },
  ]);
});

test("a created customer is named by first and last name", () => {
  const trace = toolTraceOf([
    done("create_customer", { id: "c1", firstName: "Inès", lastName: "Vitrine", links: {} }),
  ]);
  assert.deepEqual(trace.writes, [{ kind: "customerCreated", name: "Inès Vitrine" }]);
});

test("failures, refusals and unfinished calls leave no trace", () => {
  const trace = toolTraceOf([
    done("update_product", { error: "No fields to update" }),
    { type: "tool-update_customer", state: "output-error" },
    { type: "tool-list_products", state: "input-available" },
    done("create_category", { id: "k1", name: "Vélos", created: false }),
  ]);
  assert.deepEqual(trace, { reads: [], writes: [] });
});

test("a payment counts only once carried out, never while it waits for approval", () => {
  const waiting = toolTraceOf([
    done("record_payment", { status: "approval_required", approvalId: "a".repeat(21) }),
  ]);
  assert.deepEqual(waiting.writes, []);

  const recorded = toolTraceOf([
    done("record_payment", {
      status: "done",
      success: true,
      reservationNumber: "#2026-0016",
      amount: "120.00",
    }),
  ]);
  assert.deepEqual(recorded.writes, [{ kind: "paymentRecorded", number: "2026-0016" }]);
});

test("an unknown tool is ignored", () => {
  assert.deepEqual(toolTraceOf([done("send_rocket", { ok: true })]), { reads: [], writes: [] });
});
