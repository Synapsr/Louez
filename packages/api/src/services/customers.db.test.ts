import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { StoreSettings } from "@louez/types";
import type { CustomerInput } from "@louez/validations";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// A customer written from the dashboard's form: what the store requires is
// refused with what the form shows (`details`), a blank field clears its
// column, the notes save on their own, and another store's customer is not found.

const STORE = "store_customers_form";
const OTHER_STORE = "store_customers_other";

const profileField = {
  collectMode: "never" as const,
  targetMode: "all" as const,
  targets: [],
  customerEditable: false,
};
const birthDateRequired: StoreSettings = {
  reservationMode: "request",
  advanceNoticeMinutes: 0,
  customerProfile: {
    birthDate: { ...profileField, visibility: "required" },
    acquisitionSource: { ...profileField, visibility: "optional" },
    socialLinks: { ...profileField, visibility: "hidden" },
  },
};

const record = (changes: Partial<CustomerInput> = {}): CustomerInput => ({
  customerType: "individual",
  email: "ada@form.test",
  firstName: "Ada",
  lastName: "Lovelace",
  ...changes,
});

describe(
  "customers from the dashboard's form (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let service: typeof import("./customers");
    const store = { id: STORE, settings: null };

    before(async () => {
      database = await createTestDatabase("api_customers_form");
      louezDb = await import("@louez/db");
      service = await import("./customers");
      await louezDb.db.insert(louezDb.stores).values([
        { id: STORE, userId: "owner", name: "Form", slug: "customers-form" },
        { id: OTHER_STORE, userId: "other", name: "Other", slug: "customers-other" },
      ]);
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    const rowOf = async (id: string) =>
      (await louezDb.db.select().from(louezDb.customers).where(eq(louezDb.customers.id, id)))[0];
    const refusalOf = (call: Promise<unknown>) =>
      call.then(
        () => assert.fail("it should be refused"),
        (error: { data: { code: string; i18nKey: string; details: unknown } }) => error.data,
      );

    test("creates, then refuses the same e-mail and names who holds it", async () => {
      const { customerId } = await service.createCustomer(
        store,
        record({
          customerType: "business",
          companyName: "Analytical",
          country: "FR",
          companyNumber: "732 829 320",
        }),
      );
      const row = await rowOf(customerId);
      assert.equal(row?.storeId, STORE);
      assert.equal(row?.createdVia, "dashboard");
      assert.equal(row?.companyNumber, "732829320");
      assert.equal(row?.companyNumberScheme, "fr_siren");

      const refusal = await refusalOf(service.createCustomer(store, record()));
      assert.equal(refusal.code, "CUSTOMER_EMAIL_TAKEN");
      assert.equal(refusal.i18nKey, "errors.emailAlreadyExists");
      assert.deepEqual(refusal.details, { emailOwner: { id: customerId, name: "Analytical" } });
      // The same e-mail is free in another store.
      await service.createCustomer({ id: OTHER_STORE, settings: null }, record());
    });

    test("refuses a record without the birth date the store requires", async () => {
      const refusal = await refusalOf(
        service.createCustomer(
          { id: STORE, settings: birthDateRequired },
          record({ email: "b@form.test" }),
        ),
      );
      assert.equal(refusal.code, "CUSTOMER_FIELDS_INVALID");
      assert.deepEqual(refusal.details, { fieldIssues: [] });
    });

    test("an update clears a blank field and leaves the notes", async () => {
      const { customerId } = await service.createCustomer(
        store,
        record({ email: "grace@form.test", phone: "+33612345678", notes: "VIP" }),
      );
      await service.updateCustomer(
        store,
        customerId,
        record({ email: "grace@form.test", firstName: "Grace", notes: "ignored" }),
      );
      const row = await rowOf(customerId);
      assert.equal(row?.firstName, "Grace");
      assert.equal(row?.phone, null);
      assert.equal(row?.notes, "VIP");

      await service.updateCustomerNotes(STORE, customerId, "  ");
      assert.equal((await rowOf(customerId))?.notes, null);
    });

    test("another store's customer is not found", async () => {
      const { customerId } = await service.createCustomer(
        { id: OTHER_STORE, settings: null },
        record({ email: "other@form.test" }),
      );
      for (const call of [
        () => service.updateCustomer(store, customerId, record({ email: "other@form.test" })),
        () => service.updateCustomerNotes(STORE, customerId, "x"),
        () => service.deleteCustomer(STORE, customerId),
      ]) {
        assert.equal((await refusalOf(call())).code, "CUSTOMER_NOT_FOUND");
      }
      assert.ok(await rowOf(customerId));
    });
  },
);
