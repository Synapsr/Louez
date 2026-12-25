import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { connectionUrl } from "./connection-url.mjs";

describe("connectionUrl", () => {
  test("lets mysql2 ask the server for its key", () => {
    assert.equal(
      connectionUrl("mysql://louez:secret@db:3306/louez"),
      "mysql://louez:secret@db:3306/louez?allowPublicKeyRetrieval=true",
    );
  });

  test("keeps the account and the database as mysql2 reads them", () => {
    for (const databaseUrl of [
      "mysql://lou%40ez:p%40ss%3A%2F%23%25+w@db.internal:3307/my%20louez",
      'mysql://louez:a|b^c"d{e}@db/louez',
      "mysql://root@[::1]:3306/louez",
    ]) {
      const read = (address: string) => {
        const url = new URL(address);
        return {
          host: url.host,
          user: decodeURIComponent(url.username),
          password: decodeURIComponent(url.password),
          database: decodeURIComponent(url.pathname),
        };
      };
      assert.deepEqual(read(connectionUrl(databaseUrl)), read(databaseUrl));
    }
  });

  test("keeps the other options", () => {
    const { searchParams } = new URL(
      connectionUrl('mysql://louez@db/louez?ssl={"rejectUnauthorized":true}&timezone=Z'),
    );
    assert.equal(searchParams.get("ssl"), '{"rejectUnauthorized":true}');
    assert.equal(searchParams.get("timezone"), "Z");
    assert.equal(searchParams.get("allowPublicKeyRetrieval"), "true");
  });

  test("keeps a choice made in DATABASE_URL", () => {
    const databaseUrl = "mysql://louez@db/louez?allowPublicKeyRetrieval=false";
    assert.equal(connectionUrl(databaseUrl), databaseUrl);
  });

  test("leaves a missing address missing", () => {
    assert.equal(connectionUrl(undefined), undefined);
    assert.equal(connectionUrl(""), "");
  });
});
