import assert from "node:assert/strict";
import { test } from "node:test";

import { createProductSchema, productSchema } from "./product";

const translate = (key: string) => key;

const validProduct = {
  name: "Enceinte JBL",
  description: "",
  aiContext: "",
  categoryIds: [],
  price: "10",
  deposit: "",
  quantity: "1",
  status: "active" as const,
  images: [
    "/files/store-id/products/run-1-ai.webp",
    "/files/store-id/products/run-2-ai.webp",
    "/files/store-id/products/run-3-ai.webp",
  ],
  imageHistory: [
    {
      id: "history-1",
      versions: [
        {
          id: "version-1",
          url: "/files/store-id/products/run-1.webp",
          kind: "original" as const,
        },
        {
          id: "version-2",
          url: "/files/store-id/products/run-1-ai.webp",
          kind: "ai-enhanced" as const,
          createdAt: "2026-07-31T14:00:00.000Z",
        },
      ],
    },
  ],
  stockKind: "returnable",
  deliveryMode: "inherit" as const,
  pricingKind: "duration" as const,
  pricingMode: "day" as const,
  basePriceDuration: { price: "10", duration: 1, unit: "day" as const },
  pricingTiers: [],
  rateTiers: [],
  enforceStrictTiers: true,
  promotion: null,
  taxSettings: { inheritFromStore: true },
  videoUrl: "",
  accessories: [],
  trackUnits: false,
  units: [],
  bookingAttributeAxes: [],
};

test("rejects equivalent legacy and catalog axes in both product schemas", () => {
  const product = {
    ...validProduct,
    trackUnits: true,
    bookingAttributeAxes: [
      { key: "taille", label: "taille", position: 0 },
      { key: "size", label: "Size", position: 1 },
    ],
    units: [{ identifier: "bike-L", attributes: { taille: "L", size: "L" } }],
  };

  for (const schema of [createProductSchema(translate), productSchema]) {
    const result = schema.safeParse(product);
    assert.equal(result.success, false);
    if (result.success) continue;
    assert(result.error.issues.some((issue) => issue.path[0] === "bookingAttributeAxes"));
  }
});

test("preserves historical attributes and accepts distinct custom axes with the same label", () => {
  const product = {
    ...validProduct,
    trackUnits: true,
    bookingAttributeAxes: [
      { key: "taille", label: "Taille", position: 0 },
      { key: "frame_size", label: "Taille", position: 1 },
    ],
    units: [{ identifier: "bike-L", attributes: { taille: "L", frame_size: "54" } }],
  };

  for (const schema of [createProductSchema(translate), productSchema]) {
    const result = schema.safeParse(product);
    assert.equal(result.success, true);
    if (!result.success) continue;
    assert.deepEqual(result.data.units?.[0].attributes, product.units[0].attributes);
  }
});

test("accepts multiple same-origin product image paths returned by proxied storage", () => {
  assert.equal(createProductSchema(translate).safeParse(validProduct).success, true);
  assert.equal(productSchema.safeParse(validProduct).success, true);
});

test("keeps rejecting protocol-relative product image URLs", () => {
  const product = {
    ...validProduct,
    images: ["//external.example/products/image.webp"],
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, false);
  assert.equal(productSchema.safeParse(product).success, false);
});

test("validates every URL stored in product image history", () => {
  const product = {
    ...validProduct,
    imageHistory: [
      {
        id: "history-1",
        versions: [
          {
            id: "version-1",
            url: "//external.example/products/image.webp",
            kind: "original" as const,
          },
        ],
      },
    ],
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, false);
  assert.equal(productSchema.safeParse(product).success, false);
});

test("accepts a fixed-price consumable without tracked units", () => {
  const product = {
    ...validProduct,
    stockKind: "consumable",
    pricingKind: "fixed",
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, true);
  assert.equal(productSchema.safeParse(product).success, true);
});

test("accepts a fixed-price product without stock tracking", () => {
  const product = {
    ...validProduct,
    stockKind: "untracked",
    pricingKind: "fixed",
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, true);
  assert.equal(productSchema.safeParse(product).success, true);
});

test("accepts a duration-priced product without stock tracking", () => {
  const product = {
    ...validProduct,
    stockKind: "untracked",
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, true);
  assert.equal(productSchema.safeParse(product).success, true);
});

test("ignores incomplete duration fields when fixed pricing is selected", () => {
  const product = {
    ...validProduct,
    stockKind: "consumable",
    pricingKind: "fixed",
    basePriceDuration: { price: "", duration: 0, unit: "day" as const },
    pricingTiers: [{ minDuration: 0, discountPercent: 100 }],
    rateTiers: [
      {
        price: "",
        duration: 0,
        unit: "day" as const,
        discountPercent: 100,
      },
    ],
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, true);
  assert.equal(productSchema.safeParse(product).success, true);
});

test("accepts a free fixed-price consumable", () => {
  const product = {
    ...validProduct,
    price: "0",
    stockKind: "consumable",
    pricingKind: "fixed",
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, true);
  assert.equal(productSchema.safeParse(product).success, true);
});

test("accepts a free fixed-price returnable product (e.g. complimentary lock)", () => {
  const product = {
    ...validProduct,
    price: "0",
    stockKind: "returnable",
    pricingKind: "fixed",
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, true);
  assert.equal(productSchema.safeParse(product).success, true);
});

test("accepts a zero duration rate for complimentary returnable accessories", () => {
  const product = {
    ...validProduct,
    basePriceDuration: { ...validProduct.basePriceDuration, price: "0" },
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, true);
  assert.equal(productSchema.safeParse(product).success, true);
});

test("keeps rejecting negative prices for fixed and duration returnable products", () => {
  const negativeFixed = {
    ...validProduct,
    price: "-5",
    stockKind: "returnable",
    pricingKind: "fixed",
  };
  const negativeDuration = {
    ...validProduct,
    basePriceDuration: { ...validProduct.basePriceDuration, price: "-1" },
  };

  assert.equal(createProductSchema(translate).safeParse(negativeFixed).success, false);
  assert.equal(productSchema.safeParse(negativeFixed).success, false);
  assert.equal(createProductSchema(translate).safeParse(negativeDuration).success, false);
  assert.equal(productSchema.safeParse(negativeDuration).success, false);
});

test("rejects a duration-priced consumable", () => {
  const product = {
    ...validProduct,
    stockKind: "consumable",
    pricingKind: "duration",
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, false);
  assert.equal(productSchema.safeParse(product).success, false);
});

test("rejects tracked units for a consumable", () => {
  const product = {
    ...validProduct,
    stockKind: "consumable",
    pricingKind: "fixed",
    trackUnits: true,
    units: [{ identifier: "MEDIA-001" }],
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, false);
  assert.equal(productSchema.safeParse(product).success, false);
});

test("rejects tracked units when stock is not tracked", () => {
  const product = {
    ...validProduct,
    stockKind: "untracked",
    pricingKind: "fixed",
    trackUnits: true,
    units: [{ identifier: "SERVICE-001" }],
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, false);
  assert.equal(productSchema.safeParse(product).success, false);
});

test("normalizes a bare accessory id into an optional single-unit link", () => {
  const product = {
    ...validProduct,
    accessories: ["accessory-1"],
  };

  const parsed = productSchema.safeParse(product);
  assert.equal(parsed.success, true);
  assert.deepEqual(parsed.success ? parsed.data.accessories : null, [
    { accessoryId: "accessory-1", required: false, quantity: 1 },
  ]);
});

test("keeps the required flag and quantity of a detailed accessory link", () => {
  const product = {
    ...validProduct,
    accessories: [{ accessoryId: "accessory-1", required: true, quantity: 2 }],
  };

  const clientParsed = createProductSchema(translate).safeParse(product);
  assert.equal(clientParsed.success, true);
  assert.deepEqual(clientParsed.success ? clientParsed.data.accessories : null, [
    { accessoryId: "accessory-1", required: true, quantity: 2 },
  ]);
  assert.equal(productSchema.safeParse(product).success, true);
});

test("rejects an accessory link with a quantity below one", () => {
  const product = {
    ...validProduct,
    accessories: [{ accessoryId: "accessory-1", required: true, quantity: 0 }],
  };

  assert.equal(createProductSchema(translate).safeParse(product).success, false);
  assert.equal(productSchema.safeParse(product).success, false);
});

test("a product with more photos than the form adds saves, with one history per photo", () => {
  // An agent or the API may give a product up to 20 photos; the dashboard form
  // then holds a history for each one.
  const images = Array.from(
    { length: 20 },
    (_, index) => `/files/store-id/products/p${index}.webp`,
  );
  const product = {
    ...validProduct,
    images,
    imageHistory: images.map((url, index) => ({
      id: `product-image-history-initial-${index + 1}`,
      versions: [
        { id: `product-image-version-initial-${index + 1}`, url, kind: "original" as const },
      ],
    })),
  };
  for (const schema of [createProductSchema(translate), productSchema]) {
    assert.equal(schema.safeParse(product).success, true);
    const tooMany = {
      ...product,
      imageHistory: [
        ...product.imageHistory,
        {
          id: "extra",
          versions: [{ id: "extra-v", url: "/files/x.webp", kind: "original" as const }],
        },
      ],
    };
    assert.equal(schema.safeParse(tooMany).success, false);
  }
});

test("a product's delivery mode is one of the four; a server write may leave it out", () => {
  for (const deliveryMode of ["inherit", "pickup_only", "delivery_only", "optional"]) {
    const product = { ...validProduct, deliveryMode };
    assert.equal(createProductSchema(translate).safeParse(product).success, true);
    assert.equal(productSchema.safeParse(product).success, true);
  }
  const unknownMode = { ...validProduct, deliveryMode: "courier" };
  assert.equal(createProductSchema(translate).safeParse(unknownMode).success, false);
  assert.equal(productSchema.safeParse(unknownMode).success, false);

  const { deliveryMode: _omitted, ...withoutMode } = validProduct;
  assert.equal(createProductSchema(translate).safeParse(withoutMode).success, false);
  const parsed = productSchema.safeParse(withoutMode);
  assert.equal(parsed.success, true);
  assert.equal(parsed.data?.deliveryMode, undefined);
});
