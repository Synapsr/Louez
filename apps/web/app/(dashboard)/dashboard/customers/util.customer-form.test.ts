import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { CustomerFieldDefinition } from "@louez/types";
import { resolveCustomerProfileSettings, resolveStoreCustomerFormLayout } from "@louez/validations";

import type { CustomerFormCustomer } from "./customer-form.types";
import {
  getCompanyNumberLabelKey,
  getCustomerFormDefaults,
  getCustomerType,
  groupCustomerFormItems,
  hasCustomerCompanyValues,
  isCustomerRecordItemFilled,
  listCustomerRecordItems,
  toCustomerInput,
} from "./util.customer-form";

const licence: CustomerFieldDefinition = {
  id: "licence0000000000000x",
  key: "licence",
  label: "Permis",
  type: "text",
  format: null,
  options: null,
  unit: null,
  helpText: null,
  section: "",
  position: 1,
  width: "half",
  appliesTo: "all",
  isRequired: false,
  isSensitive: false,
  showOnContract: false,
  isSearchable: false,
  showInList: false,
  templateKey: null,
  isActive: true,
  scope: "customer",
  collectMode: "never",
  targetMode: "all",
  customerEditable: false,
  targets: [],
};

const customer: CustomerFormCustomer = {
  id: "customer000000000000x",
  customerType: "business",
  email: "lea@example.test",
  firstName: "Léa",
  lastName: "Martin",
  companyName: "Glisse SARL",
  companyNumber: "123456789",
  vatNumber: null,
  phone: null,
  address: null,
  city: "Vannes",
  postalCode: null,
  country: "FR",
  birthDate: null,
  acquisitionSource: "other",
  acquisitionSourceDetail: "Salon",
  socialLinks: { instagram: "  " },
  notes: "VIP",
};

const items = resolveStoreCustomerFormLayout({
  settings: {
    customerProfile: resolveCustomerProfileSettings({ socialLinks: "hidden" }),
    customerFormLayout: { email: { position: 3, width: "full" } },
  },
  scope: "customer",
  definitions: [licence],
  customerType: "business",
});

describe("getCustomerFormDefaults", () => {
  test("a new customer starts blank, with what the search already typed", () => {
    const values = getCustomerFormDefaults(undefined, {}, { firstName: "Tom", phone: "0612" });
    assert.equal(values.firstName, "Tom");
    assert.equal(values.phone, "0612");
    assert.equal(values.email, "");
    assert.deepEqual(values.socialLinks, {});
  });

  test("an existing customer's values win, blanks as empty strings", () => {
    const values = getCustomerFormDefaults(
      customer,
      { [licence.id]: "B-42" },
      { firstName: "Tom" },
    );
    assert.equal(values.firstName, "Léa");
    assert.equal(values.phone, "");
    assert.equal(values.acquisitionSource, "other");
    assert.deepEqual(values.customFields, { [licence.id]: "B-42" });
    // A blank link is not a link.
    assert.deepEqual(values.socialLinks, {});
  });
});

describe("the customer type", () => {
  test("follows the company name, never asked", () => {
    assert.equal(getCustomerType(""), "individual");
    assert.equal(getCustomerType("   "), "individual");
    assert.equal(getCustomerType("Glisse SARL"), "business");
  });

  test("an existing business keeps its type once saved again", () => {
    const values = getCustomerFormDefaults(customer, {});
    assert.equal(hasCustomerCompanyValues(values), true);
    assert.equal(toCustomerInput(values).customerType, "business");
  });

  test("a company cleared saves a person", () => {
    const values = {
      ...getCustomerFormDefaults(customer, {}),
      companyName: "",
      companyNumber: "",
      vatNumber: "",
    };
    assert.equal(hasCustomerCompanyValues(values), false);
    const input = toCustomerInput(values);
    assert.equal(input.customerType, "individual");
    assert.equal(input.companyName, undefined);
  });
});

describe("the record's Informations", () => {
  const recordItems = listCustomerRecordItems(items);

  test("everything but the record's title (names, company name), in layout order", () => {
    // The stored layout put e-mail at 3, after the licence (position 1).
    assert.deepEqual(
      recordItems.map((item) => item.key),
      [
        licence.id,
        "email",
        "phone",
        "address",
        "companyNumber",
        "vatNumber",
        "birthDate",
        "acquisitionSource",
      ],
    );
  });

  test("only what is filled shows on the card", () => {
    const filled = recordItems
      .filter((item) => isCustomerRecordItemFilled(item, customer, { [licence.id]: " " }))
      .map((item) => item.key);
    assert.deepEqual(filled, ["email", "address", "companyNumber", "acquisitionSource"]);
  });
});

describe("groupCustomerFormItems", () => {
  const keysOf = (group: readonly { key: string }[]) => group.map((item) => item.key);
  const forBusiness = { ...licence, id: "kbis00000000000000000x", appliesTo: "business" as const };
  const layout = resolveStoreCustomerFormLayout({
    settings: {
      // The owner put the phone before the e-mail and the VAT number first.
      customerFormLayout: {
        vatNumber: { position: 0, width: "half" },
        phone: { position: 1, width: "half" },
        email: { position: 2, width: "half" },
      },
    },
    scope: "customer",
    definitions: [licence, forBusiness],
  });

  test("the counter's order: names, contact, the company; the layout order inside each", () => {
    const { essentials, company, more } = groupCustomerFormItems(layout, "business");

    assert.deepEqual(essentials.map(keysOf), [
      ["firstName", "lastName"],
      ["phone", "email"],
    ]);
    assert.deepEqual(keysOf(company), ["vatNumber", "companyName", "companyNumber"]);
    // Everything else keeps the layout's order.
    const placed = new Set([...essentials.flat(), ...company].map((item) => item.key));
    assert.deepEqual(
      keysOf(more),
      keysOf(layout).filter((key) => !placed.has(key)),
    );
    assert.ok(keysOf(more).includes(forBusiness.id));
  });

  test("a person still gets the company's fields to add one, not those for businesses", () => {
    const { essentials, company, more } = groupCustomerFormItems(layout, "individual");

    assert.deepEqual(essentials.map(keysOf), [
      ["firstName", "lastName"],
      ["phone", "email"],
    ]);
    assert.deepEqual(keysOf(company), ["vatNumber", "companyName", "companyNumber"]);
    assert.ok(!keysOf(more).includes(forBusiness.id));
    assert.ok(keysOf(more).includes(licence.id));
  });
});

test("the company number is named after the customer's country", () => {
  assert.equal(getCompanyNumberLabelKey("FR"), "companyNumberSiren");
  assert.equal(getCompanyNumberLabelKey("BE"), "companyNumberBce");
  assert.equal(getCompanyNumberLabelKey(null), "companyNumber");
});
