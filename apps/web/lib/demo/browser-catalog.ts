import type { Locale } from "@/i18n/config";
import { getDemoCategories, getDemoProducts } from "@/lib/landing-demos/fixtures";
import { getDemoText } from "@/lib/landing-demos/text";
import { DEMO_VERTICALS, type DemoVerticalKey } from "./verticals";

/**
 * The bike shop's catalog: only bikes whose photo is approved for Louez's captures (the files
 * the website's screenshots use) and shows no brand on a frame. Its city bike is the landing
 * catalog's own, with that photo.
 */
const VELO_PHOTOS: Record<string, string> = { "demo-city-bike": "/demo/velo/urban.webp" };
const VELO_EXTRA = [
  {
    id: "demo-mountain-bike",
    image: "/demo/velo/mtb.webp",
    price: "26",
    deposit: "200",
    quantity: 5,
  },
  {
    id: "demo-fat-bike",
    image: "/demo/velo/fatbike.webp",
    price: "39",
    deposit: "300",
    quantity: 3,
  },
];

const veloProducts = (locale: Locale) => {
  const names = getDemoText(locale).products;
  const shared = getDemoProducts(locale)
    .filter((product) => product.id in VELO_PHOTOS)
    .map((product) => ({ ...product, images: [VELO_PHOTOS[product.id]] }));
  return [
    ...shared,
    ...VELO_EXTRA.map(({ id, image, ...product }) => ({
      ...shared[0],
      ...product,
      id,
      name: names[id],
      images: [image],
      categoryIds: ["bikes"],
    })),
  ];
};

export interface BrowserCatalog {
  name: string;
  address: string;
  city: string;
  postalCode: string;
  products: ReturnType<typeof getDemoProducts>;
  categories: ReturnType<typeof getDemoCategories>;
  descriptions: Record<string, string>;
}

/** Only the public catalog crosses the server boundary. All examples use simple daily rates. */
export function browserCatalog(key: DemoVerticalKey, locale: Locale): BrowserCatalog {
  if (key === "velo") {
    const products = veloProducts(locale);
    return {
      name: "Maison du Vélo",
      address: "12 rue des Cyclistes",
      city: "Nantes",
      postalCode: "44000",
      products,
      categories: getDemoCategories(locale)
        .map((category) => ({
          ...category,
          productCount: products.filter((p) => p.categoryIds.includes(category.id)).length,
        }))
        .filter((category) => category.productCount > 0),
      descriptions: {},
    };
  }
  const { store, products, categories } = DEMO_VERTICALS[key];
  const daily = products.filter((p) => p.pricingKind !== "fixed" && p.pricingMode === "day");
  return {
    name: store.name,
    address: store.address,
    city: store.city,
    postalCode: store.postalCode,
    products: daily.map((p) => ({
      id: p.key,
      name: p.name,
      images: p.images,
      categoryIds: [p.category],
      price: String(p.price),
      deposit: String(p.deposit),
      quantity: p.units?.reduce((sum, group) => sum + group.count, 0) || p.quantity,
      pricingMode: "day",
      basePeriodMinutes: 1440,
    })),
    categories: categories
      .map(({ name }, order) => ({
        id: name,
        name,
        order,
        productCount: daily.filter((p) => p.category === name).length,
      }))
      .filter((category) => category.productCount > 0),
    descriptions: Object.fromEntries(daily.map((p) => [p.key, p.description])),
  };
}
