import type { ReservationStatus } from "@/app/(dashboard)/dashboard/reservations/reservations-types";

// Copy for the board's components: a Breton rental shop, its products,
// customers and reservations. Fixtures only, never read from a store.

export type FixtureProduct = {
  id: string;
  name: string;
  category: string;
  dailyPrice: string;
  stock: number;
};

export const FIXTURE_PRODUCTS: readonly FixtureProduct[] = [
  {
    id: "velo-electrique",
    name: "Vélo électrique Moustache",
    category: "Vélos",
    dailyPrice: "45,00 €",
    stock: 6,
  },
  {
    id: "kayak-biplace",
    name: "Kayak biplace",
    category: "Nautique",
    dailyPrice: "38,00 €",
    stock: 4,
  },
  {
    id: "paddle",
    name: "Paddle gonflable 10'6",
    category: "Nautique",
    dailyPrice: "25,00 €",
    stock: 8,
  },
  {
    id: "combinaison",
    name: "Combinaison néoprène 4/3",
    category: "Équipement",
    dailyPrice: "12,00 €",
    stock: 15,
  },
  {
    id: "remorque",
    name: "Remorque enfant Thule",
    category: "Vélos",
    dailyPrice: "18,00 €",
    stock: 2,
  },
];

export type FixtureCustomer = { id: string; name: string; email: string; initials: string };

export const FIXTURE_CUSTOMERS: readonly FixtureCustomer[] = [
  { id: "maelle", name: "Maëlle Le Gall", email: "maelle.legall@exemple.fr", initials: "ML" },
  { id: "yann", name: "Yann Kerbrat", email: "yann.kerbrat@exemple.fr", initials: "YK" },
  { id: "soizic", name: "Soizic Morvan", email: "soizic.morvan@exemple.fr", initials: "SM" },
  { id: "erwan", name: "Erwan Le Bihan", email: "erwan.lebihan@exemple.fr", initials: "EL" },
];

export type FixtureReservation = {
  id: string;
  number: string;
  customer: string;
  product: string;
  period: string;
  amount: string;
  status: ReservationStatus;
};

export const FIXTURE_RESERVATIONS: readonly FixtureReservation[] = [
  {
    id: "r-2412",
    number: "R-2412",
    customer: "Maëlle Le Gall",
    product: "Vélo électrique Moustache",
    period: "12 → 14 déc.",
    amount: "135,00 €",
    status: "pending",
  },
  {
    id: "r-2411",
    number: "R-2411",
    customer: "Yann Kerbrat",
    product: "Kayak biplace",
    period: "10 → 11 déc.",
    amount: "76,00 €",
    status: "confirmed",
  },
  {
    id: "r-2408",
    number: "R-2408",
    customer: "Soizic Morvan",
    product: "Paddle gonflable 10'6",
    period: "8 → 15 déc.",
    amount: "175,00 €",
    status: "ongoing",
  },
  {
    id: "r-2399",
    number: "R-2399",
    customer: "Erwan Le Bihan",
    product: "Remorque enfant Thule",
    period: "1 → 3 déc.",
    amount: "54,00 €",
    status: "completed",
  },
];

/** Every status, in the order the reservations filter lists them. */
export const FIXTURE_STATUSES: readonly ReservationStatus[] = [
  "pending",
  "quote",
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
  "rejected",
  "declined",
];

/** Product photos shipped in public/ (the AI enhancement examples). */
export const FIXTURE_PHOTOS = [
  {
    id: "photo-1",
    src: "/images/ai-image-examples/enhance-example-1-after.webp",
    alt: "Photo produit 1",
  },
  {
    id: "photo-2",
    src: "/images/ai-image-examples/enhance-example-2-after.webp",
    alt: "Photo produit 2",
  },
  {
    id: "photo-3",
    src: "/images/ai-image-examples/enhance-example-3-after.webp",
    alt: "Photo produit 3",
  },
] as const;

export type FixturePhoto = (typeof FIXTURE_PHOTOS)[number];
