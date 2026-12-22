import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { CustomerFieldDefinition } from "@louez/types";
import { resolveCustomerProfileSettings, resolveStoreCustomerFormLayout } from "@louez/validations";

import type { CustomerFormCustomer } from "./customer-form.types";
import {
  formatCompanyNumber,
  getCompanyNumberLabelKey,
  getCustomerFormAddressFromDetails,
  getCustomerFormDefaults,
  isCustomerRecordItemFilled,
  layoutCustomerFormItems,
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
  test("a new customer starts as a person", () => {
    assert.equal(getCustomerFormDefaults(undefined, {}).customerType, "individual");
  });

  test("an existing business keeps its type once saved again", () => {
    const values = getCustomerFormDefaults(customer, {});
    assert.equal(values.customerType, "business");
    assert.equal(toCustomerInput(values).customerType, "business");
  });

  test("a person with a company name on file stays a person: never changed silently", () => {
    const person = { ...customer, customerType: "individual" as const };
    const values = getCustomerFormDefaults(person, {});
    assert.equal(values.customerType, "individual");
    const input = toCustomerInput(values);
    assert.equal(input.customerType, "individual");
    // The name on file is kept as it is.
    assert.equal(input.companyName, "Glisse SARL");
  });

  test("only the owner's « Ajouter une entreprise » makes a business", () => {
    const values = { ...getCustomerFormDefaults(undefined, {}), companyName: "Glisse SARL" };
    assert.equal(toCustomerInput(values).customerType, "individual");
    assert.equal(toCustomerInput({ ...values, customerType: "business" }).customerType, "business");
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

describe("layoutCustomerFormItems", () => {
  const keysOf = (entries: ReturnType<typeof layoutCustomerFormItems>) =>
    entries.map((entry) => (entry.kind === "item" ? entry.item.key : "+company"));
  const forBusiness = { ...licence, id: "kbis00000000000000000x", appliesTo: "business" as const };
  const layout = resolveStoreCustomerFormLayout({
    settings: {
      // The owner put the licence first, the phone before the e-mail, the VAT number early.
      customerFormLayout: {
        phone: { position: 1, width: "half" },
        vatNumber: { position: 2, width: "half" },
        email: { position: 3, width: "half" },
      },
    },
    scope: "customer",
    definitions: [{ ...licence, position: 0 }, forBusiness],
  });

  test("a business: every field in the owner's order, « Ajouter une entreprise » where the company starts", () => {
    const keys = keysOf(layoutCustomerFormItems(layout, "business"));
    const layoutKeys = layout.map((item) => item.key);
    const companyAt = layoutKeys.findIndex((key) =>
      ["companyName", "companyNumber", "vatNumber"].includes(key),
    );
    assert.deepEqual(keys, [
      ...layoutKeys.slice(0, companyAt),
      "+company",
      ...layoutKeys.slice(companyAt),
    ]);
    assert.ok(keys.indexOf("phone") < keys.indexOf("email"));
    assert.ok(keys.includes(forBusiness.id));
  });

  test("a person: the toggle stays, the company's fields and those for businesses do not", () => {
    const keys = keysOf(layoutCustomerFormItems(layout, "individual"));
    assert.ok(keys.includes("+company"));
    for (const key of ["companyName", "companyNumber", "vatNumber", forBusiness.id]) {
      assert.ok(!keys.includes(key), key);
    }
    assert.ok(keys.includes(licence.id));
    assert.ok(keys.indexOf("phone") < keys.indexOf("email"));
  });
});

test("a company number reads grouped, out of its field", () => {
  assert.equal(formatCompanyNumber("FR", "123456789"), "123 456 789");
  assert.equal(formatCompanyNumber("BE", "0123456789"), "0123.456.789");
  assert.equal(formatCompanyNumber("DE", "HRB 1234"), "HRB 1234");
  assert.equal(formatCompanyNumber("FR", "12345"), "12345");
});

test("the company number is named after the customer's country", () => {
  assert.equal(getCompanyNumberLabelKey("FR"), "companyNumberSiren");
  assert.equal(getCompanyNumberLabelKey("BE"), "companyNumberBce");
  assert.equal(getCompanyNumberLabelKey(null), "companyNumber");
});

describe("a picked address suggestion", () => {
  const picked = {
    placeId: "place",
    formattedAddress: "12 Rue de Siam, 29200 Brest, France",
    latitude: 48.39,
    longitude: -4.49,
    streetNumber: "12",
    street: "Rue de Siam",
    postalCode: "29200",
    city: "Brest",
    country: "France",
    countryCode: "FR",
  };

  test("fills the street, the postal code, the city and the country code", () => {
    assert.deepEqual(getCustomerFormAddressFromDetails(picked), {
      address: "12 Rue de Siam",
      postalCode: "29200",
      city: "Brest",
      country: "FR",
    });
  });

  test("gives the country as the select lists it, whatever its case", () => {
    assert.equal(getCustomerFormAddressFromDetails({ ...picked, countryCode: "be" }).country, "BE");
  });

  test("leaves the country alone when the select does not offer it, or none came", () => {
    assert.equal(getCustomerFormAddressFromDetails({ ...picked, countryCode: "RE" }).country, null);
    assert.equal(
      getCustomerFormAddressFromDetails({ ...picked, countryCode: undefined }).country,
      null,
    );
  });

  test("keeps the whole address as the street when the suggestion has no street", () => {
    const fields = getCustomerFormAddressFromDetails({
      placeId: "place",
      formattedAddress: "Île de Batz, France",
      latitude: 48.74,
      longitude: -4.01,
    });
    assert.equal(fields.address, "Île de Batz, France");
    assert.equal(fields.postalCode, "");
    assert.equal(fields.city, "");
  });
});
