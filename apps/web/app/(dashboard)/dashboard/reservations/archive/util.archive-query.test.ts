import assert from "node:assert/strict";
import { test } from "node:test";

import { RESERVATION_SEARCH_MAX, listReservationsInput } from "@louez/api/contracts/reservations";

import {
  ARCHIVE_PAGE_SIZE,
  archiveListInput,
  loadArchiveQuery,
  sameArchiveInput,
} from "./util.archive-query";

// What the archive's URL asks the list for: archived reservations only, with
// its search, its rental year and its page, each kept within what the list takes.

test("a bare URL asks for the first page of the whole archive", () => {
  const query = loadArchiveQuery(new URLSearchParams());
  assert.deepEqual(archiveListInput(query), {
    archived: "only",
    search: undefined,
    year: undefined,
    sortDirection: "desc",
    page: 1,
    limit: ARCHIVE_PAGE_SIZE,
  });
});

test("the search, the year and the page are read from the URL", () => {
  const query = loadArchiveQuery(
    new URLSearchParams({ search: "  Ada  ", year: "2029", page: "3", pageSize: "50" }),
  );
  assert.deepEqual(archiveListInput(query), {
    archived: "only",
    search: "Ada",
    year: 2029,
    sortDirection: "desc",
    page: 3,
    limit: 50,
  });
});

test("what the list cannot take reads as its default", () => {
  for (const [params, expected] of [
    [{ year: "1999" }, { year: undefined }],
    [{ year: "2101" }, { year: undefined }],
    [{ year: "twenty" }, { year: undefined }],
    [{ page: "0" }, { page: 1 }],
    [{ page: "-4" }, { page: 1 }],
    [{ pageSize: "500" }, { limit: ARCHIVE_PAGE_SIZE }],
    [{ search: "   " }, { search: undefined }],
  ] as const) {
    const input = archiveListInput(loadArchiveQuery(new URLSearchParams(params)));
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(input[key as keyof typeof input], value, JSON.stringify(params));
    }
  }
});

test("a search longer than the list takes, from an old link, is cut rather than refused", () => {
  const long = `  ${"Lovelace ".repeat(20)}`;
  const input = archiveListInput(loadArchiveQuery(new URLSearchParams({ search: long })));
  assert.equal(input.search?.length, RESERVATION_SEARCH_MAX);
  assert.equal(input.search, long.trim().slice(0, RESERVATION_SEARCH_MAX));
  assert.ok(listReservationsInput.safeParse(input).success, "the list takes it");
});

test("the server's first page is the client's only for the same input", () => {
  const server = archiveListInput(loadArchiveQuery(new URLSearchParams({ year: "2029" })));
  assert.ok(
    sameArchiveInput(
      archiveListInput(loadArchiveQuery(new URLSearchParams({ year: "2029" }))),
      server,
    ),
  );
  const others: Record<string, string>[] = [
    { year: "2030" },
    { year: "2029", search: "Ada" },
    { year: "2029", page: "2" },
  ];
  for (const params of others) {
    assert.ok(
      !sameArchiveInput(archiveListInput(loadArchiveQuery(new URLSearchParams(params))), server),
      JSON.stringify(params),
    );
  }
});
