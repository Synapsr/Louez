import type { DemoVerticalKey } from "./types";

type VerticalText = {
  /** By French category name, as the vertical declares it. */
  categories: Record<string, string>;
  /** By product key. */
  products: Record<string, { name: string; description: string }>;
};

/**
 * The browser demo's ski and event shops in English, read in every language but French: their
 * French catalog stays the one the demo stores are seeded with. The bike shop has its own
 * translations (messages/landing-demos).
 */
export const DEMO_VERTICALS_ENGLISH: Record<Exclude<DemoVerticalKey, "velo">, VerticalText> = {
  ski: {
    categories: {
      "Packs ski": "Ski packages",
      Skis: "Skis",
      Chaussures: "Boots",
      Snowboard: "Snowboard",
      "Casques & accessoires": "Helmets & accessories",
      "Raquettes & luges": "Snowshoes & sledges",
    },
    products: {
      "pack-decouverte": {
        name: "Beginner package — skis, boots and poles",
        description:
          "<p>The package to learn or ease back in: forgiving skis, comfortable boots and poles. Bindings set to your weight and level at pickup.</p><p>Ski length and boot size chosen with you at the counter.</p>",
      },
      "pack-sensation": {
        name: "Intermediate package — performance skis",
        description:
          "<p>Lively piste skis to link blue and red runs, stiffer boots and poles. Waxed on the day.</p>",
      },
      "pack-expert": {
        name: "Expert package — premium skis",
        description:
          "<p>The best of the season: premium skis sharpened every evening, performance boots. For demanding skiers, black runs and marked off-piste.</p>",
      },
      "pack-junior": {
        name: "Junior package (ages 6 to 12)",
        description:
          "<p>Skis, boots and poles for children aged 6 to 12. A helmet is recommended: add one to the rental.</p>",
      },
      "pack-snowboard": {
        name: "Snowboard package — board and boots",
        description:
          "<p>All-mountain board and quick-lace boots. Stance (regular or goofy) set at pickup.</p>",
      },
      "ski-piste": {
        name: "Piste skis “Carver 74”",
        description:
          "<p>Versatile piste skis, easy to turn and steady at moderate speed. Boots not included: add a pair or bring your own.</p>",
      },
      "ski-freeride": {
        name: "Freeride skis “Powder 98”",
        description:
          "<p>98 mm underfoot to float in fresh powder. For strong skiers; the safety kit is strongly advised off-piste.</p>",
      },
      "ski-junior": {
        name: "Junior skis",
        description: "<p>Light skis for ages 4 to 12, with quick-adjust bindings.</p>",
      },
      "chaussures-adulte": {
        name: "Adult ski boots",
        description:
          "<p>Comfort boots with heat-moulded liners. Dried and disinfected after every rental.</p>",
      },
      "chaussures-junior": {
        name: "Junior ski boots",
        description: "<p>Single-buckle boots that children can put on easily.</p>",
      },
      snowboard: {
        name: "All-mountain snowboard",
        description: "<p>Board only, bindings set to your stance.</p>",
      },
      casque: {
        name: "Ski helmet",
        description: "<p>Ventilated, adjustable helmet for adults and children.</p>",
      },
      batons: {
        name: "Ski poles",
        description: "<p>Aluminium poles, length adjusted at pickup.</p>",
      },
      masque: {
        name: "Ski goggles",
        description: "<p>Double-lens anti-fog goggles, category 3.</p>",
      },
      "kit-securite": {
        name: "Off-piste safety kit (transceiver, shovel, probe)",
        description:
          "<p>Avalanche transceiver, shovel and probe in a backpack. We show you how to use them at pickup.</p>",
      },
      raquettes: {
        name: "Snowshoes and poles",
        description: "<p>Light snowshoes with climbing bars, telescopic poles included.</p>",
      },
      luge: {
        name: "Kids’ sledge",
        description: "<p>Plastic sledge with brakes, for the resort’s sledging runs.</p>",
      },
    },
  },
  evenementiel: {
    categories: {
      "Tentes & barnums": "Tents & gazebos",
      Mobilier: "Furniture",
      "Vaisselle & nappage": "Tableware & linen",
      "Son & lumière": "Sound & lighting",
      Animations: "Entertainment",
    },
    products: {
      "barnum-3x3": {
        name: "Pop-up gazebo 3 × 3 m",
        description:
          "<p>White pop-up gazebo, up in 10 minutes, with 4 side walls and weights. Ideal for a buffet or a bar corner.</p>",
      },
      "tente-reception": {
        name: "Marquee 5 × 10 m (50 guests)",
        description:
          "<p>Aluminium frame, fire-retardant cover, clear windows. Set-up and take-down by our team included.</p>",
      },
      "table-ronde": {
        name: "Round table for 8 (Ø 160 cm)",
        description: "<p>Wooden top, folding legs. Add a round tablecloth.</p>",
      },
      "table-pliante": {
        name: "Folding table 180 × 75 cm",
        description: "<p>Rectangular table for 6 to 8 guests, polyethylene top.</p>",
      },
      "chaise-pliante": {
        name: "White folding chair",
        description: "<p>Comfortable folding chair, delivered on a trolley by the 50.</p>",
      },
      "chaise-napoleon": {
        name: "Clear Napoleon chair",
        description: "<p>The wedding chair, with a white seat cushion.</p>",
      },
      "mange-debout": {
        name: "Cocktail table with cover",
        description: "<p>High table Ø 80 cm with a white or black stretch cover.</p>",
      },
      vaisselle: {
        name: "Tableware set for 10",
        description:
          "<p>Dinner and dessert plates, cutlery, water and wine glasses, flutes. Bring it back dirty, we do the washing.</p>",
      },
      "nappe-ronde": {
        name: "White round tablecloth Ø 300 cm",
        description: "<p>Floor-length cloth for a 160 cm round table, laundering included.</p>",
      },
      sono: {
        name: "PA system: 2 speakers + wireless mic",
        description:
          "<p>Two 500 W powered speakers on stands, a Bluetooth mixer and a wireless mic. Up to 150 guests.</p>",
      },
      guirlande: {
        name: "Festoon lights 20 m",
        description: "<p>20 warm white LED bulbs, linkable, for outdoor use.</p>",
      },
      photobooth: {
        name: "Photo booth with unlimited prints",
        description:
          "<p>Touchscreen photo booth with dress-up props and unlimited prints. Delivered and set up.</p>",
      },
      popcorn: {
        name: "Popcorn machine",
        description: "<p>Professional machine on a cart, with 100 servings of corn and cones.</p>",
      },
      chauffage: {
        name: "Gas patio heater",
        description: "<p>13 kW patio heater, full gas bottle included.</p>",
      },
    },
  },
};
