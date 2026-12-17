import type {
  BusinessHours,
  DeliverySettings,
  ProductDeliveryMode,
  TaxSettings,
} from "@louez/types";

import type { EditReservationFormProps } from "@/app/(dashboard)/dashboard/reservations/[id]/edit/types";
import type { NewReservationFormProps } from "@/app/(dashboard)/dashboard/reservations/new/types";

/**
 * Development only: the states « Nouvelle réservation » can take, set from
 * its header (new-reservation-scenario-picker.tsx) and laid over what the
 * server loaded before the form gets it (new-reservation-scenario-host.tsx).
 * Nothing is written anywhere but this browser's localStorage: a creation
 * still goes to the server, which reads the store's real settings.
 *
 * Each setting is `real` (the store's own) or a value to force.
 */
export interface NewReservationScenario {
  delivery: "real" | "off" | "optional" | "required" | "included";
  multiLocation: "real" | "off" | "on";
  deliveryMinimum: "real" | "none" | "40" | "500";
  maxDistance: "real" | "none" | "10";
  freeThreshold: "real" | "none" | "50";
  coordinates: "real" | "missing";
  productsDelivery: "real" | "inherit" | "pickupOnly" | "deliveryOnly" | "conflict";
  tax: "real" | "none" | "inclusive" | "exclusive";
  insurance: "real" | "no_public" | "optional" | "required";
  /** The Tulip quote: the server's, or simulated here (a store not connected to Tulip). */
  tulipPremium: "real" | "paid" | "included";
  hours: "real" | "always" | "office" | "closure";
  advanceNotice: "real" | "0" | "1440";
  customers: "real" | "none";
}

export type ScenarioKey = keyof NewReservationScenario;

export const REAL_SCENARIO: NewReservationScenario = {
  delivery: "real",
  multiLocation: "real",
  deliveryMinimum: "real",
  maxDistance: "real",
  freeThreshold: "real",
  coordinates: "real",
  productsDelivery: "real",
  tax: "real",
  insurance: "real",
  tulipPremium: "real",
  hours: "real",
  advanceNotice: "real",
  customers: "real",
};

/** One setting of the panel: its label and its choices, in order. */
export interface ScenarioControl<K extends ScenarioKey = ScenarioKey> {
  key: K;
  label: string;
  options: Array<{ value: NewReservationScenario[K]; label: string }>;
}

const control = <K extends ScenarioKey>(
  key: K,
  label: string,
  options: Array<[NewReservationScenario[K], string]>,
): ScenarioControl<K> => ({
  key,
  label,
  options: options.map(([value, optionLabel]) => ({ value, label: optionLabel })),
});

export const SCENARIO_SECTIONS: Array<{ title: string; controls: ScenarioControl[] }> = [
  {
    title: "Livraison",
    controls: [
      control("delivery", "Livraison", [
        ["real", "Réelle"],
        ["off", "Aucune"],
        ["optional", "Au choix"],
        ["required", "Obligatoire"],
        ["included", "Incluse"],
      ]),
      control("multiLocation", "Lieux de retrait", [
        ["real", "Réels"],
        ["off", "Un seul"],
        ["on", "Plusieurs"],
      ]),
      control("deliveryMinimum", "Minimum de commande", [
        ["real", "Réel"],
        ["none", "Aucun"],
        ["40", "40 €"],
        ["500", "500 €"],
      ]),
      control("maxDistance", "Distance maximale", [
        ["real", "Réelle"],
        ["none", "Illimitée"],
        ["10", "10 km"],
      ]),
      control("freeThreshold", "Livraison offerte dès", [
        ["real", "Réel"],
        ["none", "Jamais"],
        ["50", "50 €"],
      ]),
      control("productsDelivery", "Modes par produit", [
        ["real", "Réels"],
        ["inherit", "Boutique"],
        ["pickupOnly", "Retrait seul"],
        ["deliveryOnly", "Livr. seule"],
        ["conflict", "Mélangés"],
      ]),
      control("coordinates", "Adresse de la boutique", [
        ["real", "Réelle"],
        ["missing", "Sans coordonnées"],
      ]),
    ],
  },
  {
    title: "Montants",
    controls: [
      control("tax", "Taxes", [
        ["real", "Réelles"],
        ["none", "Aucune"],
        ["inclusive", "TTC"],
        ["exclusive", "HT"],
      ]),
      control("insurance", "Assurance Tulip", [
        ["real", "Réelle"],
        ["no_public", "Aucune"],
        ["optional", "Optionnelle"],
        ["required", "Obligatoire"],
      ]),
      control("tulipPremium", "Prime Tulip", [
        ["real", "Réelle"],
        ["paid", "Payante (simulée)"],
        ["included", "Incluse (simulée)"],
      ]),
    ],
  },
  {
    title: "Dates",
    controls: [
      control("hours", "Horaires", [
        ["real", "Réels"],
        ["always", "Toujours ouvert"],
        ["office", "Bureau"],
        ["closure", "Bureau + fermeture"],
      ]),
      control("advanceNotice", "Préavis", [
        ["real", "Réel"],
        ["0", "Aucun"],
        ["1440", "24 h"],
      ]),
    ],
  },
  {
    title: "Clients",
    controls: [
      control("customers", "Fichier clients", [
        ["real", "Réel"],
        ["none", "Vide"],
      ]),
    ],
  },
];

/** Common states in one click, laid over the current choice. */
export const SCENARIO_PRESETS: Array<{ label: string; patch: Partial<NewReservationScenario> }> = [
  { label: "Retrait seul", patch: { delivery: "off", multiLocation: "off" } },
  { label: "Multi-lieux", patch: { delivery: "off", multiLocation: "on" } },
  { label: "Livraison au choix", patch: { delivery: "optional", deliveryMinimum: "none" } },
  { label: "Livraison obligatoire", patch: { delivery: "required" } },
  { label: "Livraison incluse", patch: { delivery: "included" } },
  { label: "Minimum 500 €", patch: { delivery: "optional", deliveryMinimum: "500" } },
  { label: "Zone de 10 km", patch: { delivery: "optional", maxDistance: "10" } },
  {
    label: "Produits en conflit",
    patch: { delivery: "optional", productsDelivery: "conflict" },
  },
  { label: "Taxes HT", patch: { tax: "exclusive" } },
  { label: "Taxes TTC", patch: { tax: "inclusive" } },
  { label: "Assurance au choix", patch: { insurance: "optional", tulipPremium: "paid" } },
  { label: "Assurance obligatoire", patch: { insurance: "required", tulipPremium: "paid" } },
  { label: "Assurance incluse", patch: { insurance: "optional", tulipPremium: "included" } },
  { label: "Horaires + préavis 24 h", patch: { hours: "closure", advanceNotice: "1440" } },
  { label: "Sans client", patch: { customers: "none" } },
];

export const isPresetApplied = (
  scenario: NewReservationScenario,
  patch: Partial<NewReservationScenario>,
) =>
  (Object.keys(patch) as ScenarioKey[]).every((key) => scenario[key] === patch[key]);

/** How many settings are forced, for the closed pill. */
export const countForced = (scenario: NewReservationScenario) =>
  (Object.keys(REAL_SCENARIO) as ScenarioKey[]).filter((key) => scenario[key] !== "real").length;

// --- Kept in this browser, shared by the header's picker and the form ---

const STORAGE_KEY = "louez-dev:new-reservation-scenario";
const CHANGE_EVENT = "louez-dev:new-reservation-scenario";
const REAL_SNAPSHOT = JSON.stringify(REAL_SCENARIO);

export const readScenarioSnapshot = (): string => {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return REAL_SNAPSHOT;
    // Settings added since it was stored read as real.
    return JSON.stringify({ ...REAL_SCENARIO, ...(JSON.parse(stored) as object) });
  } catch {
    return REAL_SNAPSHOT;
  }
};

export const serverScenarioSnapshot = () => REAL_SNAPSHOT;

export const parseScenario = (snapshot: string): NewReservationScenario =>
  JSON.parse(snapshot) as NewReservationScenario;

export const writeScenario = (scenario: NewReservationScenario) => {
  try {
    if (countForced(scenario) === 0) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(scenario));
  } catch {
    // Storage refused: the choice still applies until the page is left.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

export const subscribeScenario = (onChange: () => void) => {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
};

// --- The props, with the scenario laid over them ---

/** A store that never set delivery up: what forcing delivery starts from. */
const BASE_DELIVERY: DeliverySettings = {
  enabled: false,
  mode: "optional",
  pricePerKm: 1.5,
  minimumFee: 10,
  maximumDistance: null,
  freeDeliveryThreshold: null,
  minimumOrderAmountForDelivery: null,
};

const OFFICE_RANGES = [
  { openTime: "09:00", closeTime: "12:30" },
  { openTime: "14:00", closeTime: "18:00" },
];
const officeHours = (withClosure: boolean): BusinessHours => {
  const open = { isOpen: true, ranges: OFFICE_RANGES };
  const today = new Date();
  const inDays = (days: number) => {
    const date = new Date(today);
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  };
  return {
    enabled: true,
    schedule: {
      0: { isOpen: false, ranges: [] },
      1: open,
      2: open,
      3: open,
      4: open,
      5: open,
      6: { isOpen: true, ranges: [{ openTime: "09:00", closeTime: "12:00" }] },
    },
    closurePeriods: withClosure
      ? [{ id: "dev-closure", name: "Inventaire", startDate: inDays(2), endDate: inDays(4) }]
      : [],
  };
};

const FAKE_LOCATIONS: NewReservationFormProps["storeLocations"] = [
  {
    id: "dev-location-port",
    name: "Kiosque du port",
    address: "2 quai Carnot",
    city: "Concarneau",
    postalCode: "29900",
    country: "FR",
  },
  {
    id: "dev-location-plage",
    name: "Base nautique des Sables",
    address: "Plage des Sables Blancs",
    city: "Concarneau",
    postalCode: "29900",
    country: "FR",
  },
];

const productDeliveryMode = (
  mode: NewReservationScenario["productsDelivery"],
  index: number,
  real: ProductDeliveryMode,
): ProductDeliveryMode => {
  switch (mode) {
    case "real":
      return real;
    case "inherit":
      return "inherit";
    case "pickupOnly":
      return "pickup_only";
    case "deliveryOnly":
      return "delivery_only";
    case "conflict":
      // Every other product: adding two side by side shows the conflict.
      return index % 2 === 0 ? "pickup_only" : "delivery_only";
  }
};

type SimulatedTulipQuote = (items: Array<{ productId: string; quantity: number }>) => {
  inclusionEnabled: boolean;
  amount: number;
};

/**
 * The insurance a scenario forces, for « Nouvelle réservation » and the
 * edit of a reservation alike: the mode, the products Tulip knows (two in
 * three, in catalogue order, so a basket shows both kinds), and a quote
 * simulated for a store not connected to Tulip.
 */
export const simulatedInsurance = (
  scenario: Pick<NewReservationScenario, "insurance" | "tulipPremium">,
  catalogue: ReadonlyArray<{ id: string; price: string }>,
): {
  mode?: Exclude<NewReservationScenario["insurance"], "real">;
  insurable?: (productId: string) => boolean;
  devTulipQuote?: SimulatedTulipQuote;
} => {
  const result: ReturnType<typeof simulatedInsurance> = {};
  if (scenario.insurance !== "real") {
    result.mode = scenario.insurance;
    if (scenario.insurance !== "no_public") {
      const position = new Map(catalogue.map((product, index) => [product.id, index]));
      result.insurable = (productId) => (position.get(productId) ?? 0) % 3 !== 2;
    }
  }
  if (scenario.tulipPremium !== "real") {
    const included = scenario.tulipPremium === "included";
    const priceById = new Map(
      catalogue.map((product) => [product.id, Number(product.price) || 0]),
    );
    // About 7 % of each insured line's base price, at least 1 € a line;
    // included, the store bears it and the customer pays nothing.
    result.devTulipQuote = (items) => ({
      inclusionEnabled: included,
      amount: included
        ? 0
        : Math.round(
            items.reduce(
              (sum, item) =>
                sum + Math.max(1, (priceById.get(item.productId) ?? 0) * item.quantity * 0.07),
              0,
            ) * 100,
          ) / 100,
    });
  }
  return result;
};

export const applyScenario = (
  props: NewReservationFormProps,
  scenario: NewReservationScenario,
): NewReservationFormProps => {
  if (countForced(scenario) === 0) return props;
  const next: NewReservationFormProps = { ...props };

  // Delivery
  let delivery: DeliverySettings = { ...BASE_DELIVERY, ...props.deliverySettings };
  if (scenario.delivery === "off") delivery = { ...delivery, enabled: false };
  else if (scenario.delivery !== "real") {
    delivery = { ...delivery, enabled: true, mode: scenario.delivery };
  }
  if (scenario.multiLocation !== "real") {
    delivery = { ...delivery, multiLocationEnabled: scenario.multiLocation === "on" };
  }
  if (scenario.deliveryMinimum !== "real") {
    delivery = {
      ...delivery,
      minimumOrderAmountForDelivery:
        scenario.deliveryMinimum === "none" ? null : Number(scenario.deliveryMinimum),
    };
  }
  if (scenario.maxDistance !== "real") {
    delivery = {
      ...delivery,
      maximumDistance: scenario.maxDistance === "none" ? null : Number(scenario.maxDistance),
    };
  }
  if (scenario.freeThreshold !== "real") {
    delivery = {
      ...delivery,
      freeDeliveryThreshold:
        scenario.freeThreshold === "none" ? null : Number(scenario.freeThreshold),
    };
  }
  if (scenario.productsDelivery !== "real") {
    delivery = {
      ...delivery,
      perProductDeliveryModeEnabled: scenario.productsDelivery !== "inherit",
    };
    next.products = props.products.map((product, index) => ({
      ...product,
      deliveryMode: productDeliveryMode(scenario.productsDelivery, index, product.deliveryMode),
    }));
  }
  const touchesDelivery = (
    [
      "delivery",
      "multiLocation",
      "deliveryMinimum",
      "maxDistance",
      "freeThreshold",
      "productsDelivery",
    ] as const
  ).some((key) => scenario[key] !== "real");
  if (touchesDelivery) next.deliverySettings = delivery;

  // Pickup places: the store's own first, then made-up ones when there are none.
  if (scenario.multiLocation === "on" && props.storeLocations.length < 2) {
    next.storeLocations = [...props.storeLocations, ...FAKE_LOCATIONS];
  } else if (scenario.multiLocation === "off") {
    next.storeLocations = props.storeLocations.slice(0, 1);
  }

  if (scenario.coordinates === "missing") {
    next.storeLatitude = null;
    next.storeLongitude = null;
  }

  // Amounts
  if (scenario.tax !== "real") {
    const tax: TaxSettings = {
      defaultRate: 20,
      taxLabel: "TVA",
      ...props.taxSettings,
      enabled: scenario.tax !== "none",
      displayMode: scenario.tax === "exclusive" ? "exclusive" : "inclusive",
    };
    next.taxSettings = tax;
  }
  const insurance = simulatedInsurance(scenario, next.products ?? props.products);
  if (insurance.mode) next.tulipInsuranceMode = insurance.mode;
  if (insurance.insurable) {
    const insurable = insurance.insurable;
    next.products = (next.products ?? props.products).map((product) => ({
      ...product,
      tulipInsurable: insurable(product.id),
    }));
  }
  if (insurance.devTulipQuote) next.devTulipQuote = insurance.devTulipQuote;

  // Dates
  if (scenario.hours === "always") {
    next.businessHours = { ...officeHours(false), enabled: false };
  } else if (scenario.hours !== "real") {
    next.businessHours = officeHours(scenario.hours === "closure");
  }
  if (scenario.advanceNotice !== "real") {
    next.advanceNoticeMinutes = Number(scenario.advanceNotice);
  }

  // Customers
  if (scenario.customers === "none") next.customers = [];

  return next;
};

/**
 * The edit of a reservation takes the scenario's insurance only (mode,
 * products Tulip knows, simulated quote), set from « Nouvelle réservation »:
 * the rest of an edit reads the reservation as it is stored.
 */
export const applyEditScenario = (
  props: EditReservationFormProps,
  scenario: NewReservationScenario,
): EditReservationFormProps => {
  const catalogue = [
    ...props.availableProducts,
    ...props.reservation.items.flatMap((item) =>
      item.product && !props.availableProducts.some((product) => product.id === item.product?.id)
        ? [item.product]
        : [],
    ),
  ];
  // The taxes, as at creation: before or after tax, or none.
  const taxed: EditReservationFormProps =
    scenario.tax === "real"
      ? props
      : {
          ...props,
          storeSettings: {
            ...props.storeSettings,
            tax: {
              defaultRate: 20,
              taxLabel: "TVA",
              ...props.storeSettings?.tax,
              enabled: scenario.tax !== "none",
              displayMode: scenario.tax === "exclusive" ? "exclusive" : "inclusive",
            },
          } as EditReservationFormProps["storeSettings"],
        };
  const insurance = simulatedInsurance(scenario, catalogue);
  if (!insurance.mode && !insurance.devTulipQuote) return taxed;
  const insurable = insurance.insurable;
  const withInsurance = <T extends { id: string }>(product: T) =>
    insurable ? { ...product, tulipInsurable: insurable(product.id) } : product;
  return {
    ...taxed,
    tulipInsuranceMode: insurance.mode ?? props.tulipInsuranceMode,
    availableProducts: props.availableProducts.map(withInsurance),
    reservation: {
      ...props.reservation,
      items: props.reservation.items.map((item) =>
        item.product ? { ...item, product: withInsurance(item.product) } : item,
      ),
    },
    devTulipQuote: insurance.devTulipQuote ?? props.devTulipQuote,
  };
};
