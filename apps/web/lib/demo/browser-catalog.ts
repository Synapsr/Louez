import type { Locale } from "@/i18n/config";
import { getDemoCategories, getDemoProducts } from "@/lib/landing-demos/fixtures";
import { DEMO_VERTICALS, type DemoVerticalKey } from "./verticals";
import { DEMO_VERTICALS_ENGLISH } from "./verticals/english";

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
    return {
      name: "Maison du Vélo",
      address: "12 rue des Cyclistes",
      city: "Nantes",
      postalCode: "44000",
      products: getDemoProducts(locale),
      categories: getDemoCategories(locale),
      descriptions: {},
    };
  }
  const { store, products, categories } = DEMO_VERTICALS[key];
  const daily = products.filter((p) => p.pricingKind !== "fixed" && p.pricingMode === "day");
  // French in French, English in every other language.
  const english = locale === "fr" ? null : DEMO_VERTICALS_ENGLISH[key];
  return {
    name: store.name,
    address: store.address,
    city: store.city,
    postalCode: store.postalCode,
    products: daily.map((p) => ({
      id: p.key,
      name: english?.products[p.key]?.name ?? p.name,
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
        name: english?.categories[name] ?? name,
        order,
        productCount: daily.filter((p) => p.category === name).length,
      }))
      .filter((category) => category.productCount > 0),
    descriptions: Object.fromEntries(
      daily.map((p) => [p.key, english?.products[p.key]?.description ?? p.description]),
    ),
  };
}
