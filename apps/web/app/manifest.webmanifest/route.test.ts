import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";

// The manifest is read without a request: no locale cookie, no session.
mock.module("next-intl/server", {
  namedExports: {
    getLocale: async () => "en",
    getTranslations: async () => (key: string) => key,
  },
});

const initial = process.env.LOUEZ_INSTANCE_NAME;
afterEach(() => {
  if (initial === undefined) delete process.env.LOUEZ_INSTANCE_NAME;
  else process.env.LOUEZ_INSTANCE_NAME = initial;
});

const fetchManifest = async () => {
  const { GET } = await import("./route");
  const response = await GET();
  const body: unknown = await response.json();
  assert.ok(body && typeof body === "object");
  return { response, body };
};

test("without LOUEZ_INSTANCE_NAME the installed app is named Louez", async () => {
  delete process.env.LOUEZ_INSTANCE_NAME;
  const { response, body } = await fetchManifest();
  assert.equal(response.headers.get("content-type"), "application/manifest+json");
  assert.equal(response.headers.get("cache-control"), "private, max-age=0, must-revalidate");
  assert.equal(Reflect.get(body, "name"), "Louez");
  assert.equal(Reflect.get(body, "short_name"), "Louez");
  assert.equal(Reflect.get(body, "lang"), "en");
  assert.equal(Reflect.get(body, "start_url"), "/");
});

test("LOUEZ_INSTANCE_NAME names the installed app, cleaned, at request time", async () => {
  process.env.LOUEZ_INSTANCE_NAME = "  Example\nRentals\t";
  const { response, body } = await fetchManifest();
  assert.equal(response.headers.get("content-type"), "application/manifest+json");
  assert.equal(Reflect.get(body, "name"), "Example Rentals");
  assert.equal(Reflect.get(body, "short_name"), "Example Rentals");

  process.env.LOUEZ_INSTANCE_NAME = "   ";
  const blank = await fetchManifest();
  assert.equal(Reflect.get(blank.body, "name"), "Louez");
});
