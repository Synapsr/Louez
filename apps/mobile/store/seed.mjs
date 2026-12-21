/**
 * Seeds the local database (infra.mjs) with one bike-rental store per locale,
 * as Louez-store-assets/copy/demo-data.md describes them: the owner's account,
 * a fully set-up store, the twelve products and their units, customers, the
 * story of the day (data/catalog.mjs › STORY) and a season of reservations
 * around it. Writes CACHE_DIR/manifest.json, which capture.mjs reads.
 *
 * Idempotent: each locale's store and owner are deleted, then created again.
 * Run from apps/web, so the web's TypeScript sources and path aliases resolve:
 *
 *   cd apps/web && pnpm exec tsx ../mobile/store/seed.mjs [--locale=fr,de]
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  CACHE_DIR,
  CAPTURE_TIME,
  DATABASE_URL,
  LOCALES,
  OWNER_PASSWORD,
  REPO_DIR,
  STORE_DIR,
  WEB_DIR,
  ownerEmail,
  requireFromWeb,
} from "./config.mjs";
import { C1_HISTORY, CATEGORIES, PRICES, PRODUCTS, STORY } from "./data/catalog.mjs";
import { ensureCacheDir, fail, log, parseListArgs, pickFrom } from "./lib.mjs";

/** A unit of a product without variants (packages/utils/src/variants.ts). */
const DEFAULT_COMBINATION_KEY = "__default";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const MANIFEST_FILE = join(CACHE_DIR, "manifest.json");

// ---------------------------------------------------------------- data files

export function readLocaleData(locale) {
  const data = JSON.parse(readFileSync(join(STORE_DIR, "data", `${locale}.json`), "utf8"));
  const demos = JSON.parse(
    readFileSync(join(WEB_DIR, "messages", "landing-demos", `${locale}.json`), "utf8"),
  );
  return {
    ...data,
    productNames: { ...demos.products, ...data.products },
    categoryNames: { ...demos.categories, ...data.categories },
    notes: {
      customer: demos.customerNotes,
      internal: demos.internalNotes,
      ...data.notes,
    },
  };
}

// ---------------------------------------------------------------- randomness

/** Same draw for every locale: every store has the same season, in its own names. */
function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = (items) => items[Math.floor(next() * items.length)];
  const weighted = (entries) => {
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = next() * total;
    for (const [item, weight] of entries) {
      roll -= weight;
      if (roll < 0) return item;
    }
    return entries[entries.length - 1][0];
  };
  return { next, int, pick, weighted, chance: (p) => next() < p };
}

const ID_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** A 21-character id, like the app's nanoid ids. */
const newId = () =>
  Array.from(randomBytes(21), (byte) => ID_ALPHABET[byte % ID_ALPHABET.length]).join("");

// ---------------------------------------------------------------- store time

function zoneOffsetMs(instant, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The instant a wall clock in `timeZone` reads `date` (YYYY-MM-DD) at `time` (HH:MM). */
export function zonedInstant(date, time, timeZone) {
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  const wall = Date.UTC(year, month - 1, day, hours, minutes);
  let instant = wall - zoneOffsetMs(wall, timeZone);
  instant = wall - zoneOffsetMs(instant, timeZone);
  return new Date(instant);
}

const shiftDate = (date, days) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};

/** Wall-clock arithmetic in the store's zone around its "today" (always a Saturday). */
function storeClock(data) {
  const at = (dayOffset, time) =>
    zonedInstant(shiftDate(data.date, dayOffset), time, data.timezone);
  const now = at(0, CAPTURE_TIME);
  const [year, month] = data.date.split("-");
  return {
    at,
    now,
    todayStart: at(0, "00:00"),
    monthStart: zonedInstant(`${year}-${month}-01`, "00:00", data.timezone),
    weekday: (dayOffset) => (((6 + dayOffset) % 7) + 7) % 7, // 0 = Sunday
  };
}

const STORY_DAYS = { nextWednesday: 4, nextFriday: 6, nextSunday: 8 };
const storyDay = (value) => (typeof value === "number" ? value : STORY_DAYS[value]);

// ---------------------------------------------------------------- names

const foldAccents = (value) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L");

const emailLocal = (value) =>
  foldAccents(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.|\.$/g, "");

/**
 * A person of the locale, from the name as demo-data.md writes it. Names
 * written family name first (ja, ko, zh: "佐藤 美咲", "김지민", "王静") keep the
 * family name in `lastName` and the given name in `firstName`, as a customer
 * fills in the form; ko and zh, written without a space, have one-character
 * family names here.
 */
function person(data, display, romanized) {
  if (data.nameOrder === "family-given") {
    const [familyName, givenName] = display.includes(" ")
      ? display.split(" ")
      : [display.slice(0, 1), display.slice(1)];
    return { firstName: givenName, lastName: familyName, email: romanized ?? emailLocal(display) };
  }
  const [firstName, ...rest] = display.split(" ");
  return {
    firstName,
    lastName: rest.join(" "),
    email: romanized ?? data.romanized?.[display] ?? emailLocal(display),
  };
}

/** Story customers C1…C12 (demo-data.md › Customers). */
function storyPeople(data) {
  return data.customers.map((entry) =>
    Array.isArray(entry) ? person(data, entry[0], entry[1]) : person(data, entry),
  );
}

/** A filler customer drawn from the locale's given and family names. */
function drawPerson(data, random) {
  const given = random.pick(data.givenNames);
  const family = random.pick(data.familyNames);
  const [givenName, givenRoman, gender] = Array.isArray(given) ? given : [given, given, null];
  if (data.nameOrder === "family-given") {
    const [familyName, familyRoman] = family;
    return { firstName: givenName, lastName: familyName, email: `${givenRoman}.${familyRoman}` };
  }
  let familyName = family;
  let familyRoman;
  if (Array.isArray(family)) {
    // [masculine, feminine, romanized masculine?]: Polish and Russian family names agree.
    familyName = gender === "f" ? family[1] : family[0];
    familyRoman = family[2] ? (gender === "f" ? `${family[2]}a` : family[2]) : undefined;
  }
  const romanized = familyRoman
    ? `${emailLocal(givenRoman)}.${familyRoman}`
    : emailLocal(`${givenRoman} ${familyName}`);
  return { firstName: givenName, lastName: familyName, email: romanized };
}

const fillDigits = (pattern, random) => pattern.replace(/#/g, () => String(random.int(0, 9)));

const FOREIGN_TOWNS = {
  Genève: "CH",
  Basel: "CH",
  Antwerpen: "BE",
  "Buenos Aires": "AR",
  Singapore: "SG",
  Perth: "AU",
  "Monaco di Baviera": "DE",
};

function drawAddress(data, random, { local = false } = {}) {
  const [city, postalCode] = local ? data.towns[0] : random.pick(data.towns);
  if (!city || data.streets.length === 0) {
    return { address: null, city: null, postalCode: null, country: data.country };
  }
  const number = data.country === "US" ? random.int(120, 2400) : random.int(1, 120);
  return {
    address: random.pick(data.streets).replace("{n}", String(number)),
    city,
    postalCode,
    country: FOREIGN_TOWNS[city] ?? data.country,
  };
}

// ---------------------------------------------------------------- availability

/** Busy intervals per unit, so no unit is ever rented twice at once. */
class Ledger {
  constructor() {
    this.busy = new Map();
  }
  free(unitId, start, end) {
    const gap = 30 * MINUTE;
    return (this.busy.get(unitId) ?? []).every(([s, e]) => end + gap <= s || start >= e + gap);
  }
  pick(unitIds, start, end, quantity) {
    const free = unitIds.filter((unitId) => this.free(unitId, start, end));
    return free.length >= quantity ? free.slice(0, quantity) : null;
  }
  book(unitId, start, end) {
    const list = this.busy.get(unitId) ?? [];
    list.push([start, end]);
    this.busy.set(unitId, list);
  }
}

// ---------------------------------------------------------------- the season

/** What a filler booking rents: [product, quantity] lists, weighted. */
const CARTS = [
  [[["demo-city-bike", 1]], 14],
  [[["demo-city-bike", 2]], 6],
  [[["demo-electric-bike", 1]], 14],
  [[["demo-electric-bike", 2]], 4],
  [[["demo-mountain", 1]], 10],
  [[["demo-mountain", 2]], 3],
  [[["demo-gravel", 1]], 7],
  [[["demo-gravel", 2]], 2],
  [[["demo-road", 1]], 8],
  [
    [
      ["demo-touring", 2],
      ["demo-panniers", 2],
    ],
    1.5,
  ],
  [
    [
      ["demo-touring", 1],
      ["demo-panniers", 1],
    ],
    2,
  ],
  [
    [
      ["demo-city-bike", 1],
      ["demo-child-bike", 1],
    ],
    4,
  ],
  [
    [
      ["demo-electric-bike", 1],
      ["demo-child-bike", 1],
    ],
    3,
  ],
  [
    [
      ["demo-city-bike", 2],
      ["demo-trailer", 1],
    ],
    1.5,
  ],
  [
    [
      ["demo-city-bike", 1],
      ["demo-child-seat", 1],
    ],
    3,
  ],
  [
    [
      ["demo-electric-bike", 1],
      ["demo-child-seat", 1],
    ],
    3,
  ],
  [[["demo-cargo", 1]], 4],
  [[["demo-longtail", 1]], 4],
];

/** Bookings starting on a given weekday (0 = Sunday), before the horizon thins them. */
const STARTS_PER_DAY = [6.5, 4.6, 4.6, 4.8, 5.4, 7, 8.4];

/** The season around today: weeks behind it (a little quieter as they go back) and weeks ahead. */
const SEASON_BEFORE = 80;
const SEASON_AFTER = 44;

function planSeason(clock, random) {
  const plan = [];
  for (let offset = -SEASON_BEFORE; offset <= SEASON_AFTER; offset++) {
    // Today's agenda is the story's alone (demo-data.md › Home at 9:41).
    if (offset === 0) continue;
    // The spring ramps up to today (the month before runs about a tenth
    // quieter). Later weeks fill up as their bookings come in (bookedAt).
    const ramp = Math.max(0.6, 1 + Math.min(offset, 0) / 200);
    const expected = STARTS_PER_DAY[clock.weekday(offset)] * ramp;
    let count = Math.floor(expected);
    if (random.next() < expected - count) count += 1;
    for (let i = 0; i < count; i++) plan.push(planBooking(clock, random, offset));
  }
  return plan.filter(Boolean);
}

function planBooking(clock, random, startDay) {
  const cart = random.weighted(CARTS);
  const touring = cart.some(([key]) => key === "demo-touring");
  let days = touring
    ? random.weighted([
        [3, 3],
        [4, 3],
        [5, 2],
        [7, 2],
      ])
    : random.weighted([
        [1, 38],
        [2, 30],
        [3, 15],
        [4, 7],
        [5, 5],
        [7, 5],
      ]);
  const morning = random.chance(0.8);
  // A morning pickup returns on its last day's evening, an afternoon one
  // the next morning; either way the rental lasts `days` started days.
  let endDay = morning ? startDay + days - 1 : startDay + days;
  if (endDay === 0) {
    // Nothing of the season's filler falls due today.
    days += 1;
    endDay += 1;
  }
  const startTime = morning
    ? random.pick(["09:00", "09:00", "09:30", "10:00", "10:00", "10:30", "11:00"])
    : random.pick(["14:00", "14:30", "15:00", "16:00", "17:00"]);
  const endTime = morning
    ? random.pick(["17:00", "17:30", "18:00", "18:00", "18:30"])
    : random.pick(["10:00", "11:00", "12:00", "12:00"]);
  return {
    items: cart,
    start: clock.at(startDay, startTime),
    end: clock.at(endDay, endTime),
    days,
  };
}

/** How long before its start a booking was made, in days. */
const LEAD_DAYS = [
  [0, 8],
  [1, 12],
  [2, 10],
  [3, 9],
  [5, 10],
  [7, 12],
  [10, 10],
  [14, 10],
  [21, 9],
  [30, 6],
  [45, 4],
];

/** When a booking was made, or null when that moment is still ahead (not booked yet). */
function bookedAt(clock, random, start) {
  const lead = random.weighted(LEAD_DAYS);
  let created = start.getTime() - lead * DAY - random.int(30, 13 * 60) * MINUTE;
  // Nobody books at night.
  const hour = new Date(created).getUTCHours();
  if (hour < 6) created -= 7 * HOUR;
  created = Math.min(created, start.getTime() - 20 * MINUTE);
  return created < clock.now.getTime() - 15 * MINUTE ? new Date(created) : null;
}

// ---------------------------------------------------------------- rows

const money = (value) => value.toFixed(2);

function lineFor({ id, product, quantity, days, reservationId, createdAt }) {
  const perDay = product.price;
  const total = perDay * quantity * days;
  return {
    id,
    reservationId,
    productId: product.id,
    isCustomItem: false,
    quantity,
    unitPrice: money(perDay * days),
    depositPerUnit: money(product.deposit),
    totalPrice: money(total),
    taxRate: null,
    taxAmount: null,
    priceExclTax: null,
    totalExclTax: null,
    pricingBreakdown: {
      basePrice: perDay,
      effectivePrice: perDay,
      duration: days,
      pricingMode: "day",
      discountPercent: null,
      discountAmount: 0,
      tierApplied: null,
      durationMinutes: days * 1440,
      appliedPeriods: days,
      appliedRates: [{ period: 1440, price: perDay, quantity: days }],
      optimizerVersion: "v2",
      taxRate: null,
      taxAmount: null,
      subtotalExclTax: null,
      subtotalInclTax: total,
    },
    productSnapshot: {
      name: product.name,
      description: null,
      images: product.images,
      combinationKey: null,
      selectedAttributes: null,
    },
    combinationKey: null,
    selectedAttributes: null,
    createdAt,
  };
}

// ---------------------------------------------------------------- database

async function loadWeb() {
  process.env.DATABASE_URL = DATABASE_URL;
  process.env.NODE_ENV = "development";
  const load = (path) => import(pathToFileURL(join(REPO_DIR, path)).href);
  const requireFromAuth = createRequire(join(REPO_DIR, "packages", "auth", "package.json"));
  const [dbModule, notices, whatsNew, push, crypto] = await Promise.all([
    load("packages/db/src/index.ts"),
    load("packages/api/src/contracts/dismissed-notices.ts"),
    load("apps/web/lib/whats-new.constants.ts"),
    load("apps/web/lib/push/notifications.ts"),
    import(pathToFileURL(requireFromAuth.resolve("better-auth/crypto")).href),
  ]);
  return {
    db: dbModule.db,
    schema: dbModule,
    pool: globalThis.pool,
    DISMISSIBLE_NOTICE_IDS: notices.DISMISSIBLE_NOTICE_IDS,
    whatsNewIds: [whatsNew.V3_RELEASE.id, ...whatsNew.WHATS_NEW_ANNOUNCEMENTS.map((a) => a.id)],
    buildAdminNativePushPayload: push.buildAdminNativePushPayload,
    hashPassword: crypto.hashPassword,
  };
}

const BATCH = 200;
async function insertAll(db, table, rows) {
  for (let i = 0; i < rows.length; i += BATCH) {
    await db.insert(table).values(rows.slice(i, i + BATCH));
  }
}

/** Tables holding a column, from the live schema: the wipe follows new tables on its own. */
async function tablesWith(pool, column) {
  const [rows] = await pool.query(
    "SELECT table_name AS name FROM information_schema.columns WHERE table_schema = DATABASE() AND column_name = ?",
    [column],
  );
  return rows.map((row) => row.name);
}

/** Deletes a store and everything that hangs off it, then its owner's account. */
async function wipe(pool, { slug, email }) {
  const [[store]] = await pool.query("SELECT id FROM stores WHERE slug = ?", [slug]);
  if (store) {
    const id = store.id;
    const scopes = [
      [
        "inspection_item_id",
        "SELECT ii.id FROM inspection_items ii JOIN inspections i ON i.id = ii.inspection_id WHERE i.store_id = ?",
      ],
      ["inspection_id", "SELECT id FROM inspections WHERE store_id = ?"],
      [
        "reservation_item_id",
        "SELECT ri.id FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id WHERE r.store_id = ?",
      ],
      ["reservation_id", "SELECT id FROM reservations WHERE store_id = ?"],
      [
        "product_unit_id",
        "SELECT pu.id FROM product_units pu JOIN products p ON p.id = pu.product_id WHERE p.store_id = ?",
      ],
      ["product_id", "SELECT id FROM products WHERE store_id = ?"],
      ["customer_id", "SELECT id FROM customers WHERE store_id = ?"],
    ];
    for (const [column, select] of scopes) {
      const [ids] = await pool.query(select, [id]);
      if (ids.length === 0) continue;
      const list = ids.map((row) => row.id);
      for (const table of await tablesWith(pool, column)) {
        await pool.query(`DELETE FROM \`${table}\` WHERE \`${column}\` IN (?)`, [list]);
      }
    }
    for (const table of await tablesWith(pool, "store_id")) {
      if (table === "stores") continue;
      await pool.query(`DELETE FROM \`${table}\` WHERE store_id = ?`, [id]);
    }
    await pool.query("DELETE FROM stores WHERE id = ?", [id]);
  }
  const [[user]] = await pool.query("SELECT id FROM users WHERE email = ?", [email]);
  if (user) {
    for (const table of await tablesWith(pool, "user_id")) {
      if (table === "users") continue;
      await pool.query(`DELETE FROM \`${table}\` WHERE user_id = ?`, [user.id]);
    }
    await pool.query("DELETE FROM users WHERE id = ?", [user.id]);
  }
}

// ---------------------------------------------------------------- inspection

/**
 * #1044's photos, taken at the counter (direction.md › 06: the frame, the
 * wheels, the battery): the whole bike and three close-ups, cut from the
 * integrated demo's studio photo of the e-MTB (apps/web/public/demo/velo,
 * unbranded). [left, top, size] on its 1024 × 1024 pixels.
 */
const INSPECTION_SHOTS = [
  null,
  [330, 290, 400], // frame, battery and motor
  [20, 400, 400], // rear wheel, cassette and derailleur
  [620, 410, 380], // fork, front wheel and disc brake
];

/** The close-ups as data URLs (each well under the 64 KB of `photo_url`). */
async function inspectionPhotoUrls(image) {
  const sharp = requireFromWeb("sharp");
  const source = join(WEB_DIR, "public", image);
  const urls = [];
  for (const shot of INSPECTION_SHOTS) {
    if (!shot) {
      urls.push(image);
      continue;
    }
    const [left, top, size] = shot;
    const webp = await sharp(source)
      .extract({ left, top, width: size, height: size })
      .resize(480, 480)
      .webp({ quality: 72 })
      .toBuffer();
    const url = `data:image/webp;base64,${webp.toString("base64")}`;
    if (url.length > 60_000) fail(`Inspection close-up too large: ${url.length} characters`);
    urls.push(url);
  }
  return urls;
}

/** A customer's signature, drawn on the phone: a few strokes of ink on white. */
async function signatureDataUrl() {
  const sharp = requireFromWeb("sharp");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200" viewBox="0 0 600 200"><rect width="600" height="200" fill="#fff"/><g fill="none" stroke="#1b1b1f" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M70 132c18-46 40-86 56-84 15 2-6 70-22 96-8 13 10-30 30-42 17-10 26 4 22 18-5 18-25 26-36 18"/><path d="M178 126c10-14 24-26 34-20 8 6-2 22-10 26-9 4-4-14 8-18 14-5 22 8 30 6 12-3 16-30 28-28 10 2-4 34 6 38 9 3 18-22 30-24 10-2 8 18 18 18 14 0 20-36 34-36 10 0 6 20 14 22 12 3 26-10 38-14"/><path d="M362 122c22-6 46-28 70-26 20 2 10 24 30 24 22 0 44-18 70-20"/><path d="M150 160c90-10 220-14 330-20"/></g></svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

/**
 * The departure inspections of the morning's pickups, signed by the customer
 * on the phone before the bikes went out: #1042 (09:02), and #1044 (09:34),
 * whose e-MTB has the close-ups of direction.md › 06.
 */
async function seedInspections(web, { storeId, ownerId, locale, reservations }) {
  const { db, schema } = web;
  const signature = await signatureDataUrl();
  for (const ref of ["1042", "1044"]) {
    const entry = reservations.find((candidate) => candidate.ref === ref);
    const signedAt = new Date(entry.reservation.pickedUpAt.getTime() - MINUTE);
    const startedAt = new Date(signedAt.getTime() - 5 * MINUTE);
    const inspectionId = newId();
    await insertAll(db, schema.inspections, [
      {
        id: inspectionId,
        storeId,
        reservationId: entry.reservation.id,
        type: "departure",
        status: "signed",
        performedById: ownerId,
        performedAt: signedAt,
        customerSignature: signature,
        signedAt,
        signatureIp: `203.0.113.${ref === "1042" ? 42 : 44}`,
        createdAt: startedAt,
        updatedAt: signedAt,
      },
    ]);
    const items = [];
    const photos = [];
    for (const line of entry.lines) {
      const lineUnits = entry.unitLinks.filter((unit) => unit.reservationItemId === line.id);
      const image = line.productSnapshot.images[0];
      const urls = ref === "1044" ? await inspectionPhotoUrls(image) : [image];
      for (const unit of lineUnits) {
        const itemId = newId();
        items.push({
          id: itemId,
          inspectionId,
          reservationItemId: line.id,
          productUnitId: unit.productUnitId,
          productSnapshot: {
            name: line.productSnapshot.name,
            unitIdentifier: unit.identifierSnapshot,
          },
          overallCondition: "excellent",
          createdAt: startedAt,
        });
        urls.forEach((photoUrl, index) => {
          photos.push({
            id: newId(),
            inspectionItemId: itemId,
            photoKey: `store-captures/${locale}/${ref}-${unit.identifierSnapshot}-${index + 1}.webp`,
            photoUrl,
            displayOrder: index,
            createdAt: new Date(startedAt.getTime() + (photos.length + 1) * 40_000),
          });
        });
      }
    }
    await insertAll(db, schema.inspectionItems, items);
    await insertAll(db, schema.inspectionPhotos, photos);
    await insertAll(
      db,
      schema.reservationActivity,
      [
        ["inspection_departure_started", startedAt, ownerId],
        ["inspection_departure_completed", signedAt, ownerId],
        ["inspection_signed", signedAt, null],
      ].map(([activityType, createdAt, userId]) => ({
        id: newId(),
        reservationId: entry.reservation.id,
        userId,
        activityType,
        description: null,
        metadata: null,
        createdAt,
      })),
    );
  }
}

// ---------------------------------------------------------------- one store

function logoDataUrl(color) {
  // A bicycle (Lucide `bike`) on the store's colour.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${color}"/><g transform="translate(12 12) scale(1.6667)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></g></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

const WEEK_HOURS = (open, close) => ({
  isOpen: true,
  ranges: [{ openTime: open, closeTime: close }],
});

async function seedStore(web, data) {
  const { db, schema } = web;
  const random = createRandom(20270612);
  const clock = storeClock(data);
  const now = clock.now;
  const prices = PRICES[data.prices];
  if (!prices) fail(`${data.locale}: no price list "${data.prices}" in data/catalog.mjs`);

  const email = ownerEmail(data.locale);
  await wipe(web.pool, { slug: data.store.slug, email });

  const storeCreatedAt = new Date(now.getTime() - 820 * DAY);
  const ownerId = newId();
  await insertAll(db, schema.users, [
    {
      id: ownerId,
      email,
      name: data.owner,
      emailVerified: true,
      profileCompletedAt: storeCreatedAt,
      dismissedNotices: [...web.DISMISSIBLE_NOTICE_IDS],
      whatsNewProgress: { seenIds: web.whatsNewIds, dismissedFeatureIds: web.whatsNewIds },
      createdAt: storeCreatedAt,
      updatedAt: now,
    },
  ]);
  await insertAll(db, schema.accounts, [
    {
      id: newId(),
      userId: ownerId,
      providerId: "credential",
      accountId: ownerId,
      password: await web.hashPassword(OWNER_PASSWORD),
      createdAt: storeCreatedAt,
      updatedAt: now,
    },
  ]);

  const storeId = newId();
  const stripeAccountId = `acct_1Lz${emailLocal(data.store.slug).replace(/\./g, "").slice(0, 13)}`;
  const store = data.store;
  const logo = logoDataUrl(store.color);
  const storePhone = data.phone ? fillDigits(data.phone, createRandom(7)) : null;
  await insertAll(db, schema.stores, [
    {
      id: storeId,
      userId: ownerId,
      name: store.name,
      slug: store.slug,
      description: null,
      email: store.email,
      phone: storePhone,
      address:
        store.fullAddress ??
        (store.address
          ? `${store.address}, ${[store.postalCode, store.city].filter(Boolean).join(" ")}`
          : null),
      latitude: store.latitude === null ? null : String(store.latitude),
      longitude: store.longitude === null ? null : String(store.longitude),
      logoUrl: logo,
      faviconUrl: logo,
      settings: {
        reservationMode: "request",
        minRentalMinutes: 240,
        maxRentalMinutes: null,
        advanceNoticeMinutes: 60,
        turnoverBufferMinutes: 30,
        requireCustomerAddress: false,
        pendingBlocksAvailability: true,
        locale: data.locale,
        country: data.country,
        timezone: data.timezone,
        currency: data.currency,
        durationRounding: "ceil_day",
        tax: { enabled: false, defaultRate: 0, displayMode: "inclusive" },
        billingAddress: { useSameAsStore: true },
        businessHours: {
          enabled: true,
          schedule: {
            0: WEEK_HOURS("09:00", "18:30"),
            1: WEEK_HOURS("09:00", "18:30"),
            2: WEEK_HOURS("09:00", "18:30"),
            3: WEEK_HOURS("09:00", "18:30"),
            4: WEEK_HOURS("09:00", "18:30"),
            5: WEEK_HOURS("09:00", "19:00"),
            6: WEEK_HOURS("09:00", "19:00"),
          },
          closurePeriods: [],
        },
        delivery: { enabled: false },
        // On, for #1044's departure inspection (direction.md › 06); optional,
        // so nothing else waits on one.
        inspection: {
          enabled: true,
          mode: "optional",
          requireCustomerSignature: true,
          autoGeneratePdf: false,
          maxPhotosPerItem: 10,
        },
        integrationData: {},
      },
      theme: { mode: "light", primaryColor: store.color },
      stripeAccountId,
      stripeOnboardingComplete: true,
      stripeChargesEnabled: true,
      stripeConnectCompletedAt: storeCreatedAt,
      stripeMigrationBannerDismissedAt: storeCreatedAt,
      planOfferDismissedAt: storeCreatedAt,
      allowSearchIndexing: false,
      onboardingCompleted: true,
      createdAt: storeCreatedAt,
      updatedAt: now,
    },
  ]);
  await insertAll(db, schema.storeMembers, [
    {
      id: newId(),
      storeId,
      userId: ownerId,
      role: "owner",
      createdAt: storeCreatedAt,
      updatedAt: now,
    },
  ]);
  await insertAll(db, schema.storeStripeAccounts, [
    {
      id: newId(),
      storeId,
      stripeAccountId,
      status: "active",
      activatedAt: storeCreatedAt,
      createdAt: storeCreatedAt,
      updatedAt: now,
    },
  ]);

  // ------------------------------------------------------------- catalog
  const categoryIds = new Map();
  await insertAll(
    db,
    schema.categories,
    CATEGORIES.map((key, order) => {
      const categoryId = newId();
      categoryIds.set(key, categoryId);
      return {
        id: categoryId,
        storeId,
        name: data.categoryNames[key],
        description: null,
        imageUrl: null,
        order,
        createdAt: storeCreatedAt,
        updatedAt: now,
      };
    }),
  );

  const products = new Map();
  const productRows = [];
  const productCategoryRows = [];
  const unitRows = [];
  PRODUCTS.forEach((spec, index) => {
    const productId = newId();
    const [price, deposit] = prices[spec.key];
    const name = data.productNames[spec.key];
    if (!name) fail(`${data.locale}: no name for ${spec.key}`);
    const images = [spec.image];
    const unitIds = [];
    for (let n = 1; n <= spec.units; n++) {
      const unitId = newId();
      unitIds.push(unitId);
      unitRows.push({
        id: unitId,
        productId,
        identifier: String(n).padStart(2, "0"),
        notes: null,
        images: [],
        attributes: null,
        combinationKey: DEFAULT_COMBINATION_KEY,
        lifecycleStatus: "active",
        createdAt: storeCreatedAt,
        updatedAt: now,
      });
    }
    productRows.push({
      id: productId,
      storeId,
      categoryId: categoryIds.get(spec.category),
      name,
      slug: spec.key.replace(/^demo-/, ""),
      description: null,
      images,
      price: money(price),
      deposit: money(deposit),
      basePeriodMinutes: 1440,
      pricingMode: "day",
      taxSettings: { inheritFromStore: true },
      enforceStrictTiers: false,
      quantity: spec.units,
      trackUnits: true,
      displayOrder: index,
      status: "active",
      createdAt: storeCreatedAt,
      updatedAt: now,
    });
    productCategoryRows.push({
      id: newId(),
      productId,
      categoryId: categoryIds.get(spec.category),
      position: 0,
      createdAt: storeCreatedAt,
    });
    products.set(spec.key, {
      id: productId,
      name,
      price,
      deposit,
      images,
      unitIds,
      units: unitRows.slice(-spec.units),
    });
  });
  await insertAll(db, schema.products, productRows);
  await insertAll(db, schema.productCategories, productCategoryRows);
  await insertAll(db, schema.productUnits, unitRows);

  // ------------------------------------------------------------- customers
  const customerRows = [];
  const usedEmails = new Set();
  const addCustomer = (
    who,
    { createdAt, createdVia = "storefront", local = false, note = null },
  ) => {
    let localPart = who.email;
    for (let n = 2; usedEmails.has(localPart); n++) localPart = `${who.email}${n}`;
    usedEmails.add(localPart);
    const row = {
      id: newId(),
      storeId,
      customerType: "individual",
      email: `${localPart}@example.com`,
      firstName: who.firstName,
      lastName: who.lastName,
      phone: data.phone ? fillDigits(data.phone, random) : null,
      ...drawAddress(data, random, { local }),
      acquisitionSource:
        createdVia === "dashboard"
          ? random.pick(["walk_in", "word_of_mouth", null])
          : random.pick(["search_engine", "search_engine", "social_media", "word_of_mouth", null]),
      createdVia,
      notes: note,
      createdAt,
      updatedAt: createdAt,
    };
    customerRows.push(row);
    return row;
  };

  const ledger = new Ledger();
  const reservations = [];

  /** Records a booking: its lines, units, payments and history, in the store's state at 9:41. */
  const book = ({
    customer,
    items,
    start,
    end,
    days,
    status,
    createdAt,
    source = "online",
    story = {},
  }) => {
    const reservationId = newId();
    const lines = [];
    const unitLinks = [];
    let subtotal = 0;
    let deposit = 0;
    const blocks = status !== "cancelled";
    // The app lists a reservation's items by id, and shows the first one's
    // photo: ids that sort in cart order keep the bike ahead of its child seat.
    const linePrefix = newId().slice(0, 19);
    for (const [index, [key, quantity]] of items.entries()) {
      const product = products.get(key);
      const id = `${linePrefix}${String(index).padStart(2, "0")}`;
      const line = lineFor({ id, product, quantity, days, reservationId, createdAt });
      lines.push(line);
      subtotal += product.price * quantity * days;
      deposit += product.deposit * quantity;
      if (!blocks) continue;
      const unitIds = ledger.pick(product.unitIds, start.getTime(), end.getTime(), quantity);
      if (!unitIds) return null;
      for (const unitId of unitIds) {
        unitLinks.push({
          id: newId(),
          reservationItemId: line.id,
          productUnitId: unitId,
          identifierSnapshot: product.units.find((unit) => unit.id === unitId).identifier,
          assignedAt: createdAt,
        });
      }
    }
    // Every line fits: book the units.
    for (const link of unitLinks) ledger.book(link.productUnitId, start.getTime(), end.getTime());

    const accepted =
      status === "pending"
        ? null
        : new Date(
            Math.min(
              createdAt.getTime() + (20 + (subtotal % 7) * 37) * MINUTE,
              now.getTime() - 5 * MINUTE,
            ),
          );
    const pickedUpAt = story.pickedUpAt
      ? story.pickedUpAt
      : status === "ongoing" || status === "completed"
        ? new Date(start.getTime() + random.int(-10, 25) * MINUTE)
        : null;
    const returnedAt =
      status === "completed" ? new Date(end.getTime() + random.int(-90, 15) * MINUTE) : null;
    const paysOnline = source === "online" && status !== "pending" && status !== "cancelled";
    const paidAt = paysOnline ? accepted : pickedUpAt;
    const signedAt = paysOnline
      ? paidAt
      : status === "ongoing" || status === "completed"
        ? pickedUpAt
        : null;
    const holdsDeposit = deposit > 0 && (status === "ongoing" || status === "completed");
    const depositStatus =
      deposit === 0
        ? "none"
        : status === "completed"
          ? "released"
          : status === "ongoing"
            ? "authorized"
            : status === "cancelled"
              ? "none"
              : "pending";

    const reservation = {
      id: reservationId,
      storeId,
      customerId: customer.id,
      locale: data.locale,
      number: story.number ?? null,
      status,
      startDate: start,
      endDate: end,
      subtotalAmount: money(subtotal),
      depositAmount: money(deposit),
      totalAmount: money(subtotal),
      subtotalExclTax: null,
      taxAmount: null,
      taxRate: null,
      // Signed on the payment page when paid online, else at the counter.
      signedAt: signedAt,
      signatureIp: signedAt ? `203.0.113.${random.int(2, 250)}` : null,
      signatureMethod: signedAt ? (paysOnline ? "payment_page" : "in_store") : null,
      depositStatus,
      depositPaymentIntentId: holdsDeposit ? `pi_3Lz${newId().slice(0, 16)}` : null,
      depositAuthorizationExpiresAt:
        depositStatus === "authorized" ? new Date(pickedUpAt.getTime() + 7 * DAY) : null,
      stripeCustomerId: source === "online" ? `cus_${newId().slice(0, 14)}` : null,
      stripePaymentMethodId: holdsDeposit ? `pm_${newId().slice(0, 14)}` : null,
      pickedUpAt,
      returnedAt,
      currency: data.currency,
      customerNotes: story.customerNote ?? null,
      internalNotes: story.internalNote ?? null,
      outboundMethod: "store",
      returnMethod: "store",
      deliveryOption: "pickup",
      deliveryFee: money(0),
      pickupLocationSnapshot: {
        type: "primary",
        name: store.name,
        address: store.address || null,
        city: store.city || null,
        postalCode: store.postalCode || null,
        country: data.country,
      },
      discountAmount: money(0),
      source,
      createdAt,
      billableAt: web.schema.initialBillableAt(status, createdAt),
      updatedAt: returnedAt ?? pickedUpAt ?? accepted ?? createdAt,
    };

    const activity = [];
    const payments = [];
    const act = (activityType, at, { byOwner = true, metadata = null } = {}) =>
      activity.push({
        id: newId(),
        reservationId,
        userId: byOwner ? ownerId : null,
        activityType,
        description: null,
        metadata,
        createdAt: at,
      });
    act("created", createdAt, { byOwner: source !== "online", metadata: { source } });
    if (accepted) act(status === "cancelled" ? "cancelled" : "confirmed", accepted);
    if (paidAt && status !== "cancelled") {
      payments.push({
        id: newId(),
        reservationId,
        amount: money(subtotal),
        type: "rental",
        method: paysOnline
          ? "stripe"
          : random.weighted([
              ["card", 6],
              ["cash", 3],
              ["transfer", 1],
            ]),
        status: "completed",
        origin: paysOnline ? "payment_request" : "manual",
        stripePaymentIntentId: paysOnline ? `pi_3Lz${newId().slice(0, 16)}` : null,
        stripeChargeId: paysOnline ? `ch_3Lz${newId().slice(0, 16)}` : null,
        stripeAccountId: paysOnline ? stripeAccountId : null,
        currency: data.currency,
        paidAt,
        createdAt: paidAt,
        updatedAt: paidAt,
      });
      act("payment_received", paidAt, { byOwner: !paysOnline, metadata: { amount: subtotal } });
      if (paysOnline) act("contract_signed", paidAt, { byOwner: false });
    }
    if (pickedUpAt) {
      if (!paysOnline) act("contract_signed", pickedUpAt);
      act("picked_up", pickedUpAt);
    }
    if (holdsDeposit) {
      payments.push({
        id: newId(),
        reservationId,
        amount: money(deposit),
        type: "deposit_hold",
        method: "stripe",
        status: depositStatus === "authorized" ? "authorized" : "cancelled",
        origin: "deposit",
        stripePaymentIntentId: reservation.depositPaymentIntentId,
        stripeAccountId,
        authorizationExpiresAt: new Date(pickedUpAt.getTime() + 7 * DAY),
        currency: data.currency,
        paidAt: pickedUpAt,
        createdAt: pickedUpAt,
        updatedAt: returnedAt ?? pickedUpAt,
      });
      act("deposit_authorized", pickedUpAt, { byOwner: false, metadata: { amount: deposit } });
    }
    if (returnedAt) {
      act("returned", returnedAt);
      if (holdsDeposit) act("deposit_released", returnedAt, { metadata: { amount: deposit } });
    }

    const entry = { reservation, lines, unitLinks, activity, payments, ref: story.number };
    reservations.push(entry);
    return entry;
  };

  // Story customers C1…C12, and the story itself (demo-data.md › The story).
  const people = storyPeople(data);
  const storyCustomers = [];
  const c1CreatedAt = new Date(
    now.getTime() - (Math.max(...C1_HISTORY.map(([d]) => -d)) + 9) * DAY,
  );
  people.forEach((who, index) => {
    const ref = STORY.find((entry) => entry.customer === index + 1);
    const createdAt =
      index === 0
        ? c1CreatedAt
        : ref
          ? new Date(now.getTime() - ref.createdMinutesAgo * MINUTE - random.int(2, 9) * MINUTE)
          : new Date(now.getTime() - random.int(20, 300) * DAY);
    storyCustomers.push(
      addCustomer(who, {
        createdAt,
        local: index === 0,
        note: index === 0 ? data.notes.c1 : null,
      }),
    );
  });

  for (const entry of STORY) {
    const start = clock.at(storyDay(entry.start[0]), entry.start[1]);
    const end = clock.at(storyDay(entry.end[0]), entry.end[1]);
    const booked = book({
      customer: storyCustomers[entry.customer - 1],
      items: entry.items,
      start,
      end,
      days: entry.days,
      status: entry.status,
      createdAt: new Date(now.getTime() - entry.createdMinutesAgo * MINUTE),
      story: {
        number: entry.ref,
        pickedUpAt: entry.pickedUpAt ? clock.at(entry.pickedUpAt[0], entry.pickedUpAt[1]) : null,
        customerNote: entry.customerNote ? data.notes.customer : null,
        internalNote: entry.internalNote ? data.notes.internal : null,
      },
    });
    if (!booked) fail(`${data.locale}: no units for #${entry.ref}`);
  }

  // C1's past seasons: four completed rentals.
  for (const [dayOffset, key, quantity, days] of C1_HISTORY) {
    const start = clock.at(dayOffset, "09:30");
    const end = clock.at(dayOffset + days - 1, "18:00");
    book({
      customer: storyCustomers[0],
      items: [[key, quantity]],
      start,
      end,
      days,
      status: "completed",
      createdAt: new Date(start.getTime() - random.int(3, 20) * DAY),
    });
  }

  // Last season's customers, some of whom come back this season.
  const returning = [];
  for (let i = 0; i < 40; i++) {
    const dayOffset = -random.int(300, 400);
    const plan = planBooking(clock, random, dayOffset);
    const createdAt = new Date(plan.start.getTime() - random.int(1, 20) * DAY);
    const customer = addCustomer(drawPerson(data, random), { createdAt });
    if (book({ customer, ...plan, status: "completed", createdAt })) returning.push(customer);
  }

  // The season around today.
  const season = planSeason(clock, random)
    .map((plan) => ({ ...plan, createdAt: bookedAt(clock, random, plan.start) }))
    .filter((plan) => plan.createdAt)
    .sort((a, b) => a.createdAt - b.createdAt);
  const debugCounts = {};
  for (const plan of season) {
    const past = plan.end.getTime() < clock.todayStart.getTime();
    const ongoing = plan.start.getTime() < now.getTime() && plan.end.getTime() > now.getTime();
    const status = random.chance(0.04)
      ? "cancelled"
      : past
        ? "completed"
        : ongoing
          ? "ongoing"
          : "confirmed";
    const source = random.weighted([
      ["online", 75],
      ["manual", 15],
      ["phone", 10],
    ]);
    const comesBack = returning.length > 0 && random.chance(0.4);
    const customer = comesBack
      ? random.pick(returning.filter((c) => c.createdAt < plan.createdAt))
      : addCustomer(drawPerson(data, random), {
          createdAt: new Date(plan.createdAt.getTime() - random.int(1, 6) * MINUTE),
          createdVia: source === "online" ? "storefront" : "dashboard",
        });
    if (!customer) continue;
    let booked = book({ customer, ...plan, status, source });
    // What they wanted is out on those dates: they take another bike.
    for (let tries = 0; !booked && tries < 3; tries++) {
      booked = book({ customer, ...plan, items: random.weighted(CARTS), status, source });
    }
    if (process.env.LOUEZ_STORE_DEBUG) {
      const key = `${plan.createdAt.toISOString().slice(0, 7)} ${booked ? "booked" : "full"}`;
      debugCounts[key] = (debugCounts[key] ?? 0) + 1;
    }
    if (booked && !comesBack) returning.push(customer);
    if (!booked && !comesBack) customerRows.pop();
  }

  if (process.env.LOUEZ_STORE_DEBUG) log(JSON.stringify(debugCounts));

  // Numbers: the story's refs as written, the rest in booking order below #1053.
  const taken = new Set(STORY.map((entry) => entry.ref));
  const others = reservations
    .filter((entry) => !entry.ref)
    .sort((a, b) => a.reservation.createdAt - b.reservation.createdAt);
  const free = [];
  for (let n = 1052; free.length < others.length; n--)
    if (!taken.has(String(n))) free.push(String(n));
  free.reverse();
  others.forEach((entry, index) => {
    entry.reservation.number = free[index];
  });

  await insertAll(db, schema.customers, customerRows);
  await insertAll(
    db,
    schema.reservations,
    reservations.map((entry) => entry.reservation),
  );
  await insertAll(
    db,
    schema.reservationItems,
    reservations.flatMap((entry) => entry.lines),
  );
  await insertAll(
    db,
    schema.reservationItemUnits,
    reservations.flatMap((entry) => entry.unitLinks),
  );
  await insertAll(
    db,
    schema.reservationActivity,
    reservations.flatMap((entry) => entry.activity),
  );
  await insertAll(
    db,
    schema.payments,
    reservations.flatMap((entry) => entry.payments),
  );

  await seedInspections(web, { storeId, ownerId, locale: data.locale, reservations });

  // #1042's invoice, issued when it was paid (direction.md › 04, Documents).
  // The page lists an invoice's number and amount: its snapshots stay bare.
  const invoiced = reservations.find((entry) => entry.ref === "1042");
  const invoicePayment = invoiced.payments.find((payment) => payment.type === "rental");
  if (invoicePayment) {
    const issued = invoicePayment.paidAt;
    const issueDate = new Intl.DateTimeFormat("en-CA", { timeZone: data.timezone }).format(issued);
    // Its place in the year's series: one invoice per rental paid before it.
    const sequence =
      1 +
      reservations
        .flatMap((entry) => entry.payments)
        .filter((payment) => payment.type === "rental" && payment.paidAt < issued)
        .filter((payment) => payment.paidAt.getUTCFullYear() === issued.getUTCFullYear()).length;
    const number = `F-${issueDate.slice(0, 4)}-${String(sequence).padStart(5, "0")}`;
    const documentId = newId();
    const total = invoiced.reservation.totalAmount;
    await insertAll(db, schema.documents, [
      {
        id: documentId,
        reservationId: invoiced.reservation.id,
        type: "invoice",
        number,
        fileUrl: "data:application/pdf;base64,",
        fileName: `${number}.pdf`,
        generatedAt: issued,
        createdAt: issued,
      },
    ]);
    await insertAll(db, schema.invoices, [
      {
        id: newId(),
        storeId,
        reservationId: invoiced.reservation.id,
        customerId: invoiced.reservation.customerId,
        type: "invoice",
        kind: "initial",
        number,
        issueDate,
        currency: data.currency,
        sellerSnapshot: { name: store.name },
        buyerSnapshot: {
          name: `${storyCustomers[0].firstName} ${storyCustomers[0].lastName}`.trim(),
        },
        lines: [],
        vatBreakdown: [],
        totalExclTax: total,
        totalTax: "0.00",
        totalInclTax: total,
        en16931Snapshot: {},
        documentId,
        processingRule: "b2c",
        transmissionStatus: "not_applicable",
        createdAt: issued,
        updatedAt: issued,
      },
    ]);
  }

  // ------------------------------------------------------------- manifest
  const byRef = (ref) => reservations.find((entry) => entry.ref === ref).reservation;
  const request = byRef("1053");
  const c3 = storyCustomers[2];
  const push = web.buildAdminNativePushPayload(
    "reservation_new",
    {
      // As the server's context has them (util.notification-currency.ts).
      store: {
        id: storeId,
        slug: store.slug,
        name: store.name,
        settings: { currency: data.currency },
      },
      reservation: {
        id: request.id,
        number: request.number,
        totalAmount: request.totalAmount,
        currency: request.currency,
      },
      customer: { firstName: c3.firstName, lastName: c3.lastName },
    },
    data.locale,
  );

  const monthStart = clock.monthStart.getTime();
  const thisMonth = (date) => date.getTime() >= monthStart && date.getTime() <= now.getTime();
  // The same stretch of the month before, which Home's trend compares with.
  const [year, month, day] = data.date.split("-").map(Number);
  const previous = new Date(Date.UTC(year, month - 2, 1));
  const previousMonth = `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, "0")}`;
  const previousStart = zonedInstant(`${previousMonth}-01`, "00:00", data.timezone).getTime();
  const previousNow = zonedInstant(
    `${previousMonth}-${String(day).padStart(2, "0")}`,
    CAPTURE_TIME,
    data.timezone,
  ).getTime();
  const collected = (from, to) =>
    reservations
      .flatMap((entry) => entry.payments)
      .filter((payment) => payment.type === "rental" && payment.status === "completed")
      .filter((payment) => payment.paidAt.getTime() >= from && payment.paidAt.getTime() < to)
      .reduce((sum, payment) => sum + Number(payment.amount), 0);
  const stats = {
    reservations: reservations.length,
    customers: customerRows.length,
    bookingsThisMonth: reservations.filter((entry) => thisMonth(entry.reservation.createdAt))
      .length,
    newCustomersThisMonth: customerRows.filter((row) => thisMonth(row.createdAt)).length,
    collectedThisMonth: collected(monthStart, now.getTime()),
    collectedMonthBefore: collected(previousStart, previousNow),
  };

  return {
    locale: data.locale,
    email,
    storeId,
    storeName: store.name,
    slug: store.slug,
    timezone: data.timezone,
    date: data.date,
    now: now.toISOString(),
    currency: data.currency,
    reservations: {
      request: request.id,
      paid: byRef("1042").id,
      inspection: byRef("1044").id,
    },
    customer: storyCustomers[0].id,
    push: { title: push.title, body: push.body },
    stats,
  };
}

// ---------------------------------------------------------------- main

async function main() {
  const { values } = parseListArgs({ locale: { type: "string" } });
  const locales = pickFrom(LOCALES, values.locale, "locale");
  ensureCacheDir();
  const web = await loadWeb();
  const manifest = existsSync(MANIFEST_FILE) ? JSON.parse(readFileSync(MANIFEST_FILE, "utf8")) : {};
  for (const locale of locales) {
    const entry = await seedStore(web, readLocaleData(locale));
    manifest[locale] = entry;
    writeFileSync(MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`);
    const { stats } = entry;
    log(
      `${locale}: ${entry.storeName} (${entry.slug}), ${stats.reservations} reservations, ` +
        `${stats.customers} customers; this month ${stats.bookingsThisMonth} bookings, ` +
        `${stats.newCustomersThisMonth} new customers, ${Math.round(stats.collectedThisMonth)} ${entry.currency} collected ` +
        `(${Math.round(stats.collectedMonthBefore)} the month before by this day)`,
    );
  }
  await web.pool.end();
}

await main();
