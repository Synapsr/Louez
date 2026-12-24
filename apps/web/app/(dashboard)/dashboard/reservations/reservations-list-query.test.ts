import assert from "node:assert/strict";
import { test } from "node:test";

import { RESERVATION_SORTS, listReservationsInput } from "@louez/api/contracts/reservations";

import {
  hasReservationListFilters,
  loadReservationListState,
  toListSort,
  toReservationListInput,
  toTableSorting,
} from "./reservations-list-query";

test("a bare URL reads as the first page of the whole list, newest first", () => {
  assert.deepEqual(toReservationListInput(loadReservationListState({})), {
    archived: "exclude",
    status: undefined,
    period: undefined,
    operation: undefined,
    paymentMethod: undefined,
    search: undefined,
    sort: undefined,
    sortDirection: "desc",
    page: 1,
    limit: 25,
  });
});

test("the URL's filters, sort and page become the list's input", () => {
  const input = toReservationListInput(
    loadReservationListState({
      status: "pending",
      period: "overdue",
      operation: "return",
      paymentMethod: "stripe",
      search: "  Morel ",
      sort: "amount",
      sortDirection: "asc",
      page: "3",
      pageSize: "50",
    }),
  );

  assert.deepEqual(input, {
    archived: "exclude",
    status: "pending",
    period: "overdue",
    operation: "return",
    paymentMethod: "stripe",
    search: "Morel",
    sort: "amount",
    sortDirection: "asc",
    page: 3,
    limit: 50,
  });
  assert.ok(listReservationsInput.safeParse(input).success);
});

test("a value the list does not take reads as no filter, never as a refused query", () => {
  const input = toReservationListInput(
    loadReservationListState({
      status: "declined",
      period: "year",
      paymentMethod: "bitcoin",
      sort: "items",
      sortDirection: "sideways",
      page: "-2",
      pageSize: "5000",
      search: "x".repeat(300),
    }),
  );

  assert.equal(input.status, undefined);
  assert.equal(input.period, undefined);
  assert.equal(input.paymentMethod, undefined);
  assert.equal(input.sort, undefined);
  assert.equal(input.sortDirection, "desc");
  assert.equal(input.page, 1);
  assert.equal(input.limit, 100);
  assert.ok(listReservationsInput.safeParse(input).success);
});

test("only a filter that narrows the list counts as one", () => {
  assert.equal(hasReservationListFilters(loadReservationListState({ status: "all" })), false);
  assert.equal(hasReservationListFilters(loadReservationListState({ search: "x" })), false);
  assert.equal(hasReservationListFilters(loadReservationListState({ operation: "return" })), true);
  assert.equal(hasReservationListFilters(loadReservationListState({ status: "quote" })), true);
});

test("the table reads the URL's sort, the start date latest first by default", () => {
  assert.deepEqual(toTableSorting({ sort: null, sortDirection: null }), [
    { id: "startDate", desc: true },
  ]);
  assert.deepEqual(toTableSorting({ sort: "customer", sortDirection: "asc" }), [
    { id: "customer", desc: false },
  ]);
});

test("each sortable column of the table writes its sort and direction back to the URL", () => {
  for (const sort of RESERVATION_SORTS) {
    assert.deepEqual(toListSort([{ id: sort, desc: true }]), { sort, sortDirection: "desc" });
    assert.deepEqual(toListSort([{ id: sort, desc: false }]), { sort, sortDirection: "asc" });
    // And the URL reads it back as the same sort.
    const state = loadReservationListState({ sort, sortDirection: "asc" });
    assert.deepEqual(toTableSorting(state), [{ id: sort, desc: false }]);
  }
  // A column the list does not sort by, or no sorting, writes nothing.
  assert.equal(toListSort([{ id: "items", desc: true }]), null);
  assert.equal(toListSort([]), null);
});
