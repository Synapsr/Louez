import { productPromotionSchema } from "./product-promotion";
import { supportedLocales } from "@louez/types";
import { z } from "zod";

import { isValidImageUrl } from "./image";
import { productDeliveryModeSchema } from "./product";

const dateTimeOrDateSchema = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));

const customerEmailSchema = z.string().trim().toLowerCase().pipe(z.email().max(320));

export const storefrontAvailabilityInputSchema = z.object({
  startDate: dateTimeOrDateSchema,
  endDate: dateTimeOrDateSchema,
  productIds: z.array(z.string().length(21)).optional(),
});

export const storefrontCalendarInputSchema = z.object({
  productId: z.string().length(21),
  periods: z
    .array(
      z
        .object({
          startDate: z.string().datetime({ offset: true }),
          endDate: z.string().datetime({ offset: true }),
        })
        .refine((period) => {
          const duration = Date.parse(period.endDate) - Date.parse(period.startDate);
          return duration > 0 && duration <= 3 * 366 * 24 * 60 * 60 * 1000;
        }),
    )
    .max(62),
});

export const storefrontCalendarOutputSchema = z.array(
  z.object({
    available: z.boolean(),
  }),
);

export const storefrontResolveCombinationInputSchema = z.object({
  productId: z.string().length(21),
  quantity: z.number().int().min(1),
  startDate: dateTimeOrDateSchema,
  endDate: dateTimeOrDateSchema,
  selectedAttributes: z.record(z.string(), z.string()).optional(),
});

export const storefrontCartResolveInputSchema = z.object({
  lines: z
    .array(
      z.object({
        lineId: z.string().min(1).max(128),
        parentLineId: z.string().min(1).max(128).optional(),
        productId: z.string().length(21),
        quantity: z.number().int().min(1),
        startDate: dateTimeOrDateSchema,
        endDate: dateTimeOrDateSchema,
        selectedAttributes: z.record(z.string(), z.string()).optional(),
      }),
    )
    .max(100),
});

export const storefrontAvailabilityRouteQuerySchema = z.object({
  startDate: dateTimeOrDateSchema,
  endDate: dateTimeOrDateSchema,
  productIds: z.string().nullish(),
});

// ---------------------------------------------------------------------------
// Storefront procedure outputs. They mirror the `AvailabilityResponse` and
// `CombinationResolutionResult` shapes of @louez/types so the client keeps
// the same inferred types once the procedures validate their output.
// ---------------------------------------------------------------------------

const stockStatusSchema = z.enum(["available", "limited", "unavailable"]);
const unitAttributesSchema = z.record(z.string(), z.string());
const pricingModeSchema = z.enum(["hour", "day", "week"]);
const stockKindSchema = z.enum(["returnable", "consumable", "untracked"]);

export const storefrontCombinationAvailabilitySchema = z.object({
  combinationKey: z.string(),
  selectedAttributes: unitAttributesSchema,
  totalQuantity: z.number(),
  reservedQuantity: z.number(),
  availableQuantity: z.number(),
  status: stockStatusSchema,
});

export const storefrontProductAvailabilitySchema = z.object({
  productId: z.string(),
  totalQuantity: z.number().nullable(),
  reservedQuantity: z.number(),
  availableQuantity: z.number().nullable(),
  status: stockStatusSchema,
  reason: z.enum(["out_of_stock", "required_accessory_out_of_stock"]).optional(),
  combinations: z.array(storefrontCombinationAvailabilitySchema).optional(),
  combinationsByKey: z.record(z.string(), storefrontCombinationAvailabilitySchema).optional(),
});

export const storefrontAvailabilityOutputSchema = z.object({
  products: z.array(storefrontProductAvailabilitySchema),
  period: z.object({
    startDate: z.string(),
    endDate: z.string(),
  }),
  businessHoursValidation: z
    .object({
      valid: z.boolean(),
      errors: z.array(z.string()),
    })
    .optional(),
  advanceNoticeValidation: z
    .object({
      valid: z.boolean(),
      minimumStartTime: z.string().optional(),
      advanceNoticeMinutes: z.number().optional(),
    })
    .optional(),
});

export const storefrontResolveCombinationOutputSchema = z.object({
  combinationKey: z.string(),
  selectedAttributes: unitAttributesSchema,
  availableQuantity: z.number().nullable(),
});

const storefrontSeasonalPricingSchema = z.object({
  id: z.string(),
  name: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  basePrice: z.number(),
  tiers: z.array(
    z.object({
      id: z.string(),
      minDuration: z.number().nullable(),
      discountPercent: z.number().nullable(),
      displayOrder: z.number(),
    }),
  ),
  rates: z.array(
    z.object({
      id: z.string(),
      price: z.number(),
      period: z.number(),
      displayOrder: z.number(),
    }),
  ),
});

export const storefrontCartLineResolutionSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("resolved"),
    lineId: z.string(),
    parentLineId: z.string().optional(),
    productId: z.string(),
    productName: z.string(),
    productImage: z.string().nullable(),
    price: z.number(),
    deposit: z.number(),
    maxQuantity: z.number().nullable(),
    quantity: z.number(),
    pricingKind: z.enum(["duration", "fixed"]),
    stockKind: stockKindSchema,
    deliveryMode: productDeliveryModeSchema,
    required: z.boolean(),
    requiredQuantity: z.number().nullable(),
    requiredAccessories: z.array(
      z.object({
        productId: z.string(),
        required: z.literal(true),
        quantity: z.number().int().min(1),
      }),
    ),
    pricingMode: pricingModeSchema,
    productPricingMode: pricingModeSchema,
    basePeriodMinutes: z.number().nullable(),
    enforceStrictTiers: z.boolean(),
    promotion: productPromotionSchema.nullable().optional(),
    pricingTiers: z.array(
      z.object({
        id: z.string(),
        minDuration: z.number(),
        discountPercent: z.number(),
        period: z.number().nullable(),
        price: z.number().nullable(),
      }),
    ),
    seasonalPricings: z.array(storefrontSeasonalPricingSchema).optional(),
    /**
     * Deterministic unit combination the line books, resolved with the same
     * rule as `availability.resolveCombination`. Null when no single
     * combination holds the whole quantity (the line must be split).
     */
    combination: storefrontResolveCombinationOutputSchema.nullable(),
  }),
  z.object({
    status: z.literal("unavailable"),
    lineId: z.string(),
    parentLineId: z.string().optional(),
    productId: z.string(),
    reason: z.enum(["product_unavailable", "insufficient_stock", "required_accessory_unavailable"]),
    stockKind: stockKindSchema.optional(),
    maxQuantity: z.number().optional(),
  }),
]);

export const storefrontCartResolveOutputSchema = z.object({
  lines: z.array(storefrontCartLineResolutionSchema),
});

export const reservationSignOutputSchema = z.object({
  success: z.literal(true),
  signedBy: z.literal("customer"),
  signedAt: z.string(),
});

export const dashboardReservationGetByIdInputSchema = z.object({
  reservationId: z.string().length(21),
});

/** Billing identity a reservation is invoiced under; identifiers are checked against the buyer country server-side. */
export const dashboardReservationUpdateBillingInputSchema = z.object({
  reservationId: z.string().length(21),
  customerType: z.enum(["individual", "business"]),
  companyName: z.string().trim().max(255).default(""),
  companyNumber: z.string().trim().max(64).default(""),
  vatNumber: z.string().trim().max(64).default(""),
});

export const dashboardReservationGetAvailableUnitsInputSchema = z.object({
  reservationItemId: z.string().length(21),
});

export const dashboardReservationAssignUnitsInputSchema = z.object({
  reservationItemId: z.string().length(21),
  unitIds: z.array(z.string().length(21)).max(500),
  overrideTurnoverBuffer: z.boolean().optional(),
});

/**
 * An amount a dashboard payment form sends: the text the person typed, which
 * the write judges as it is (no number in between to round it). The write
 * refuses any text that is not a plain decimal its currency holds.
 */
const typedAmountSchema = z.string().max(32);

export const dashboardReservationRequestPaymentInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z.object({
    type: z.enum(["rental", "deposit", "custom"]),
    amount: typedAmountSchema.optional(),
    channels: z.object({
      email: z.boolean(),
      sms: z.boolean(),
    }),
    customMessage: z.string().max(5000).optional(),
  }),
});

export const dashboardReservationGetPaymentMethodInputSchema = z.object({
  reservationId: z.string().length(21),
});

export const dashboardReservationPreviewConfirmationStockInputSchema = z.object({
  reservationId: z.string().length(21),
});

export const dashboardReservationRecordPaymentInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z.object({
    type: z.enum(["rental", "deposit", "deposit_return", "damage", "adjustment"]),
    amount: typedAmountSchema,
    method: z.enum(["cash", "card", "transfer", "check", "other"]),
    paidAt: z.union([dateTimeOrDateSchema, z.date()]).optional(),
    notes: z.string().max(10000).optional(),
  }),
});

export const dashboardReservationRefundManualPaymentInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z.object({
    paymentId: z.string().length(21),
    amount: typedAmountSchema,
    method: z.enum(["cash", "card", "transfer", "check", "other"]),
    notes: z.string().max(10000).optional(),
  }),
});

export const dashboardReservationDeletePaymentInputSchema = z.object({
  paymentId: z.string().length(21),
});

export const dashboardReservationReturnDepositInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z.object({
    amount: typedAmountSchema,
    // `online` asks the processor the deposit was paid on; the others record what was done.
    method: z.enum(["cash", "card", "transfer", "check", "other", "online"]),
    notes: z.string().max(10000).optional(),
  }),
});

export const dashboardReservationRecordDamageInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z.object({
    amount: typedAmountSchema,
    method: z.enum(["cash", "card", "transfer", "check", "other"]),
    notes: z.string().max(10000),
  }),
});

export const dashboardReservationCreateDepositHoldInputSchema = z.object({
  reservationId: z.string().length(21),
});

/** What shows the damage, for a processor that keeps nothing of a deposit without it. */
export const CAPTURE_PROOF_MAX_BYTES = 8 * 1024 * 1024;
export const CAPTURE_PROOF_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
] as const;

export const dashboardReservationCaptureDepositHoldInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z.object({
    amount: typedAmountSchema,
    reason: z.string().trim().min(1).max(10000),
    proof: z
      .file()
      .min(1)
      .max(CAPTURE_PROOF_MAX_BYTES)
      .mime([...CAPTURE_PROOF_TYPES])
      .optional(),
  }),
});

export const dashboardReservationReleaseDepositHoldInputSchema = z.object({
  reservationId: z.string().length(21),
});

export const dashboardReservationSendReservationEmailInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z.object({
    templateId: z.string().trim().min(1).max(100),
    customSubject: z.string().max(500).optional(),
    customMessage: z.string().max(100000).optional(),
  }),
});

export const dashboardReservationGetEmailRenderContextInputSchema = z.object({
  reservationId: z.string().length(21),
});

export const dashboardReservationSendModificationEmailInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z
    .object({
      previousStartDate: z.union([dateTimeOrDateSchema, z.date()]).optional(),
      previousEndDate: z.union([dateTimeOrDateSchema, z.date()]).optional(),
    })
    .optional(),
});

export const dashboardReservationSendAccessLinkInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z
    .object({
      customMessage: z.string().max(100000).optional(),
    })
    .optional(),
});

export const dashboardReservationSendAccessLinkSmsInputSchema = z.object({
  reservationId: z.string().length(21),
});

const manualDeliveryFeeSchema = z.number().min(0).max(1_000_000);

export const dashboardReservationUpdateReservationInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z.object({
    startDate: z.union([dateTimeOrDateSchema, z.date()]).optional(),
    endDate: z.union([dateTimeOrDateSchema, z.date()]).optional(),
    // The pickup day is not billed; absent: the reservation keeps its own.
    pickupDayUnbilled: z.boolean().optional(),
    notifyCustomerByEmail: z.boolean().optional(),
    tulipInsuranceOptIn: z.boolean().optional(),
    overrideTurnoverBuffer: z.boolean().optional(),
    allowOverbooking: z.boolean().optional(),
    // The total the form showed, compared under the locks with what is written.
    expectedTotal: z.number().min(0).optional(),
    // The reservation as the form loaded it, compared under the locks with the one stored.
    loadedEditToken: z.string().max(128).optional(),
    delivery: z
      .object({
        outbound: z.object({
          method: z.enum(["store", "address"]),
          locationId: z.string().length(21).nullable().optional(),
          address: z.string().max(1000).optional(),
          city: z.string().max(255).optional(),
          postalCode: z.string().max(20).optional(),
          country: z.string().max(2).optional(),
          latitude: z.number().optional(),
          longitude: z.number().optional(),
        }),
        return: z.object({
          method: z.enum(["store", "address"]),
          locationId: z.string().length(21).nullable().optional(),
          address: z.string().max(1000).optional(),
          city: z.string().max(255).optional(),
          postalCode: z.string().max(20).optional(),
          country: z.string().max(2).optional(),
          latitude: z.number().optional(),
          longitude: z.number().optional(),
        }),
      })
      .optional(),
    // The delivery fee for both legs, set by hand; null leaves it to the
    // store's rates; absent: as the reservation keeps it.
    manualDeliveryFee: manualDeliveryFeeSchema.nullable().optional(),
    items: z
      .array(
        z.object({
          id: z.string().length(21).optional(),
          productId: z.string().length(21).nullable().optional(),
          quantity: z.number().int().min(1),
          unitPrice: z.number(),
          depositPerUnit: z.number().min(0),
          isManualPrice: z.boolean().optional(),
          pricingMode: z.enum(["hour", "day", "week"]).optional(),
          /** A custom line's kind: one amount ("fixed") or a price per period. */
          pricingKind: z.enum(["duration", "fixed"]).optional(),
          // Covered by the Tulip contract, chosen line by line; absent: the line keeps its choice.
          tulipInsured: z.boolean().optional(),
          productSnapshot: z.object({
            name: z.string().trim().min(1).max(500),
            description: z.string().max(100000).nullable().optional(),
            images: z.array(z.string().max(2048)).optional(),
          }),
        }),
      )
      .optional(),
  }),
});

export const dashboardReservationPreviewTulipQuoteInputSchema = z.object({
  reservationId: z.string().length(21),
  payload: z.object({
    startDate: z.union([dateTimeOrDateSchema, z.date()]),
    endDate: z.union([dateTimeOrDateSchema, z.date()]),
    tulipInsuranceOptIn: z.boolean().optional(),
    items: z
      .array(
        z.object({
          productId: z.string().length(21).nullable().optional(),
          quantity: z.number().int().min(1),
        }),
      )
      .max(500),
  }),
});

export const dashboardReservationPreviewManualTulipQuoteInputSchema = z.object({
  payload: z.object({
    customerId: z.string().length(21).optional(),
    newCustomer: z
      .object({
        email: customerEmailSchema,
        firstName: z.string().trim().min(1).max(200),
        lastName: z.string().trim().min(1).max(200),
        phone: z.string().trim().max(50).optional(),
      })
      .optional(),
    startDate: z.union([dateTimeOrDateSchema, z.date()]),
    endDate: z.union([dateTimeOrDateSchema, z.date()]),
    tulipInsuranceOptIn: z.boolean().optional(),
    items: z
      .array(
        z.object({
          productId: z.string().length(21),
          quantity: z.number().int().min(1),
        }),
      )
      .max(500),
  }),
});

export const dashboardReservationCreateManualReservationInputSchema = z.object({
  payload: z.object({
    customerId: z.string().length(21).optional(),
    newCustomer: z
      .object({
        email: customerEmailSchema,
        firstName: z.string().trim().min(1).max(200),
        lastName: z.string().trim().min(1).max(200),
        phone: z.string().trim().max(50).optional(),
      })
      .optional(),
    startDate: z.union([dateTimeOrDateSchema, z.date()]),
    endDate: z.union([dateTimeOrDateSchema, z.date()]),
    items: z.array(
      z.object({
        productId: z.string().length(21),
        quantity: z.number().int().min(1),
        selectedAttributes: z.record(z.string(), z.string()).optional(),
        priceOverride: z
          .object({
            unitPrice: z.number().min(0),
          })
          .optional(),
        // Covered by the Tulip contract, chosen line by line (dashboard).
        tulipInsured: z.boolean().optional(),
      }),
    ),
    customItems: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(500),
          description: z.string().max(100000),
          unitPrice: z.number(),
          deposit: z.number().min(0),
          quantity: z.number().int().min(1),
          pricingMode: z.enum(["hour", "day", "week"]),
          /** One amount per unit whatever the length ("fixed"), or per period. */
          pricingKind: z.enum(["duration", "fixed"]).optional(),
        }),
      )
      .optional(),
    delivery: z
      .object({
        outbound: z.object({
          method: z.enum(["store", "address"]),
          locationId: z.string().length(21).nullable().optional(),
          address: z.string().max(1000).optional(),
          city: z.string().max(255).optional(),
          postalCode: z.string().max(20).optional(),
          country: z.string().max(2).optional(),
          latitude: z.number().min(-90).max(90).optional(),
          longitude: z.number().min(-180).max(180).optional(),
        }),
        return: z.object({
          method: z.enum(["store", "address"]),
          locationId: z.string().length(21).nullable().optional(),
          address: z.string().max(1000).optional(),
          city: z.string().max(255).optional(),
          postalCode: z.string().max(20).optional(),
          country: z.string().max(2).optional(),
          latitude: z.number().min(-90).max(90).optional(),
          longitude: z.number().min(-180).max(180).optional(),
        }),
        // Past the store's maximum distance, delivered anyway on the owner's
        // word (dashboard only).
        beyondRangeAccepted: z.boolean().optional(),
      })
      .optional(),
    // The delivery fee for both legs, set by hand; absent: the store's rates give it.
    manualDeliveryFee: manualDeliveryFeeSchema.optional(),
    internalNotes: z.string().max(100000).optional(),
    discountAmount: z.number().min(0).optional(),
    depositOverride: z.number().min(0).optional(),
    tulipInsuranceOptIn: z.boolean().optional(),
    sendConfirmationEmail: z.boolean().optional(),
    sendAsQuote: z.boolean().optional(),
    allowOverbooking: z.boolean().optional(),
    // The pickup day is not billed; absent: the store's rule decides.
    pickupDayUnbilled: z.boolean().optional(),
    // The total the form showed, compared under the locks with what is written.
    expectedTotal: z.number().min(0).optional(),
  }),
});

const optionalContactEmailSchema = z
  .string()
  .trim()
  .max(255, "errors.invalidData")
  .transform((value) => (value === "" ? null : value))
  .pipe(z.email("errors.invalidData").nullable());

const optionalContactPhoneSchema = z
  .string()
  .trim()
  .max(50, "errors.invalidData")
  .transform((value) => (value === "" ? null : value));

/** The storefront contact page settings, saved whole under `settings.contact`. */
export const updateStoreContactInputSchema = z.object({
  layout: z.enum(["full", "message", "single"]),
  primaryChannel: z.enum(["phone", "whatsapp", "email"]),
  phone: z.boolean(),
  sms: z.boolean(),
  whatsapp: z.boolean(),
  whatsappNumber: optionalContactPhoneSchema,
  email: z.boolean(),
  form: z.boolean(),
  formRecipientEmail: optionalContactEmailSchema,
  formPhoneField: z.enum(["hidden", "optional", "required"]),
  intro: z
    .string()
    .trim()
    .max(600, "errors.invalidData")
    .transform((value) => (value === "" ? null : value)),
});

// Owners paste either the bare token or the whole
// `<meta name="google-site-verification" content="…">` tag Search Console
// shows; only the token is stored.
const extractGoogleSiteVerificationToken = (value: string): string => {
  const tag = value.match(/content\s*=\s*["']([^"']+)["']/i);
  return (tag ? tag[1] : value).trim();
};

/** Search engine settings, saved whole under `settings.seo`. */
export const updateStoreSeoInputSchema = z.object({
  googleSiteVerification: z
    .string()
    .trim()
    .max(500, "errors.invalidData")
    .transform(extractGoogleSiteVerificationToken)
    .pipe(
      z
        .string()
        .max(200, "errors.invalidData")
        .regex(/^[A-Za-z0-9_-]*$/, "errors.invalidData"),
    )
    .transform((value) => (value === "" ? null : value)),
});

const s3UrlSchema = z
  .string()
  .refine(
    (url) => !url.startsWith("data:"),
    "Base64 images are not allowed. Please upload images to S3.",
  )
  .refine((url) => isValidImageUrl(url), "Invalid image URL. Must be a valid S3 URL.");

// ---------------------------------------------------------------------------
// Online store editor: one procedure, one optional slice per editor section.
// A slice that is present replaces what it covers; an absent slice leaves
// the row untouched, so the client only sends what changed.
// ---------------------------------------------------------------------------

const emptyToNull = (value: string): string | null => (value === "" ? null : value);

/** The visible text of editor HTML, for length checks and emptiness. */
const stripTags = (html: string): string =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .trim();

/** A full `http(s)` URL, or nothing. Blank inputs read as "no link". */
const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(500, "errors.invalidData")
  .transform(emptyToNull)
  .pipe(z.url({ protocol: /^https?$/, error: "errors.invalidData" }).nullable());

const optionalOwnedImageSchema = z.union([s3UrlSchema, z.literal(""), z.null()]).optional();

const hexColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid hex color");

const onlineStoreIdentityInputSchema = z.object({
  name: z.string().trim().min(2, "errors.invalidData").max(255, "errors.invalidData"),
  /** Editor HTML; null once its text is blank. Sanitised on write. */
  tagline: z
    .string()
    .max(4000, "errors.invalidData")
    .refine((value) => stripTags(value).length <= 240, "errors.invalidData")
    .transform((value) => (stripTags(value) === "" ? null : value)),
  /** Editor HTML; sanitised on write. */
  description: z.string().max(100000, "errors.invalidData"),
  /** ISO 639-1 storefront language; null follows the visitor's browser. */
  locale: z
    .string()
    .regex(/^[a-z]{2}$/, "errors.invalidData")
    .nullable(),
  logoUrl: optionalOwnedImageSchema,
  darkLogoUrl: optionalOwnedImageSchema,
  faviconUrl: optionalOwnedImageSchema,
  theme: z.object({
    mode: z.enum(["light", "dark"]),
    primaryColor: hexColorSchema,
  }),
});

const onlineStoreHomeInputSchema = z.object({
  heroImages: z.array(s3UrlSchema).max(5).optional(),
  heroLayout: z.enum(["cover", "split"]),
  heroAlign: z.enum(["start", "center", "end"]),
  heroVerticalAlign: z.enum(["start", "center", "end"]),
  catalogBrowseMode: z.enum(["products", "categories"]),
  maxDiscountPercent: z.number().int().min(0).max(100).nullable(),
  announcement: z.object({
    enabled: z.boolean(),
    text: z.string().trim().max(200, "errors.invalidData"),
    href: optionalHttpUrlSchema,
  }),
  homeSections: z.object({
    map: z.boolean(),
    reviews: z.boolean(),
    reassurance: z.boolean(),
  }),
});

const onlineStoreSocialLinksSchema = z.object({
  instagram: optionalHttpUrlSchema,
  facebook: optionalHttpUrlSchema,
  tiktok: optionalHttpUrlSchema,
  youtube: optionalHttpUrlSchema,
  linkedin: optionalHttpUrlSchema,
  x: optionalHttpUrlSchema,
  website: optionalHttpUrlSchema,
});

const onlineStoreContactInputSchema = z.object({
  email: optionalContactEmailSchema,
  phone: optionalContactPhoneSchema,
  address: z.string().trim().max(1000, "errors.invalidData").transform(emptyToNull),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  /** The contact page itself, saved whole under `settings.contact`. */
  channels: updateStoreContactInputSchema,
  social: onlineStoreSocialLinksSchema,
  headerPhone: z.boolean(),
});

const onlineStoreLegalInputSchema = z.object({
  cgv: z.string().max(100000, "errors.invalidData"),
  legalNotice: z.string().max(100000, "errors.invalidData"),
  includeFullCgvInContract: z.boolean(),
  footerNote: z.string().trim().max(500, "errors.invalidData").transform(emptyToNull),
});

const onlineStoreSeoInputSchema = z.object({
  googleSiteVerification: updateStoreSeoInputSchema.shape.googleSiteVerification.optional(),
  shareImageUrl: optionalOwnedImageSchema,
  /** False hides the store from search engines and AI assistants, and keeps it off the marketplace. */
  allowSearchIndexing: z.boolean().optional(),
});

export const updateOnlineStoreInputSchema = z.object({
  identity: onlineStoreIdentityInputSchema.optional(),
  home: onlineStoreHomeInputSchema.optional(),
  contact: onlineStoreContactInputSchema.optional(),
  legal: onlineStoreLegalInputSchema.optional(),
  seo: onlineStoreSeoInputSchema.optional(),
});

export const dashboardIntegrationsGetTulipStateInputSchema = z.object({});

export const dashboardIntegrationsGetTulipProductStateInputSchema = z.object({
  productId: z.string().length(21),
});

export const dashboardIntegrationsListCatalogInputSchema = z.object({});

export const dashboardIntegrationsListCategoryInputSchema = z.object({
  category: z.string().trim().min(1).max(60),
});

export const dashboardIntegrationsGetDetailInputSchema = z.object({
  integrationId: z.string().trim().min(1).max(60),
});

export const dashboardIntegrationsSetEnabledInputSchema = z.object({
  integrationId: z.string().trim().min(1).max(60),
  enabled: z.boolean(),
});

export const dashboardIntegrationsGetCalendarStateInputSchema = z.object({});

export const dashboardIntegrationsUpdateGoogleCalendarSettingsInputSchema = z.object({
  syncPendingReservations: z.boolean(),
  cancelledReservationBehavior: z.enum(["show", "hide"]),
});

export const dashboardIntegrationsResyncGoogleCalendarInputSchema = z.object({});

export const dashboardIntegrationsDisconnectGoogleCalendarInputSchema = z.object({
  deleteEvents: z.boolean().default(false),
});

export const dashboardIntegrationsConnectTulipInputSchema = z.object({
  renterUid: z.string().trim().min(1).max(120),
});

export const dashboardIntegrationsUpdateTulipConfigurationInputSchema = z.object({
  publicMode: z.enum(["required", "optional", "no_public"]),
});

export const dashboardIntegrationsUpsertTulipProductMappingInputSchema = z.object({
  productId: z.string().length(21),
  tulipProductId: z.string().trim().min(1).max(50).nullable(),
});

const tulipProductTypeSchema = z.string().trim().min(1).max(80);
const tulipProductSubtypeSchema = z.string().trim().min(1).max(80);

const tulipPurchasedDateSchema = z.union([
  z.string().datetime({ offset: true }),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
]);

export const dashboardIntegrationsPushTulipProductUpdateInputSchema = z.object({
  productId: z.string().length(21),
  title: z.string().trim().max(255).nullable().optional(),
  productType: tulipProductTypeSchema.nullable().optional(),
  productSubtype: tulipProductSubtypeSchema.nullable().optional(),
  purchasedDate: tulipPurchasedDateSchema.nullable().optional(),
  brand: z.string().trim().max(120).nullable().optional(),
  model: z.string().trim().max(120).nullable().optional(),
  valueExcl: z.number().min(0).max(1_000_000).nullable().optional(),
  margin: z.number().min(0).max(1_000_000).nullable().optional(),
});

export const dashboardIntegrationsCreateTulipProductInputSchema = z.object({
  productId: z.string().length(21),
  title: z.string().trim().max(255).nullable().optional(),
  productType: tulipProductTypeSchema.nullable().optional(),
  productSubtype: tulipProductSubtypeSchema.nullable().optional(),
  purchasedDate: tulipPurchasedDateSchema.nullable().optional(),
  brand: z.string().trim().max(120).nullable().optional(),
  model: z.string().trim().max(120).nullable().optional(),
  valueExcl: z.number().min(0).max(1_000_000).nullable().optional(),
  margin: z.number().min(0).max(1_000_000).nullable().optional(),
});

export const dashboardIntegrationsDisconnectTulipInputSchema = z.object({});

export const addressAutocompleteInputSchema = z.object({
  query: z.string().trim().min(3).max(200),
});

export const addressDetailsInputSchema = z.object({
  placeId: z.string().trim().min(1).max(255),
});

export const addressReverseGeocodeInputSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const routeDistanceInputSchema = z.object({
  originLatitude: z.number().min(-90).max(90),
  originLongitude: z.number().min(-180).max(180),
  destinationLatitude: z.number().min(-90).max(90),
  destinationLongitude: z.number().min(-180).max(180),
});

export const reservationSignInputSchema = z.object({
  reservationId: z.string().length(21),
});

// About 1 MB: a drawn PNG weighs a few dozen kilobytes.
const MAX_SIGNATURE_DATA_URL_LENGTH = 1_000_000;
const SIGNATURE_DATA_URL_PREFIX = "data:image/png;base64,";
// A signature pad is a few hundred pixels wide, times the screen's pixel ratio.
const MAX_SIGNATURE_SIDE = 4096;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * A real PNG, read from its header: the magic bytes, then the IHDR chunk with its width and
 * height. Only the first 24 bytes are decoded.
 */
export const isSignaturePng = (dataUrl: string): boolean => {
  if (!dataUrl.startsWith(SIGNATURE_DATA_URL_PREFIX)) return false;
  const base64 = dataUrl.slice(SIGNATURE_DATA_URL_PREFIX.length);
  if (base64.length < 100 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false;

  let header: string;
  try {
    header = atob(base64.slice(0, 32));
  } catch {
    return false;
  }
  const byte = (index: number) => header.charCodeAt(index);
  if (!PNG_MAGIC.every((value, index) => byte(index) === value)) return false;
  if (header.slice(12, 16) !== "IHDR") return false;

  const readUint32 = (offset: number) =>
    ((byte(offset) << 24) |
      (byte(offset + 1) << 16) |
      (byte(offset + 2) << 8) |
      byte(offset + 3)) >>>
    0;
  const width = readUint32(16);
  const height = readUint32(20);
  return width > 0 && height > 0 && width <= MAX_SIGNATURE_SIDE && height <= MAX_SIGNATURE_SIDE;
};

/**
 * The customer's signature on a signing link's page: their name, the signature they drew,
 * and the language they read the document in.
 */
export const signingLinkSubmitSchema = z.object({
  signerName: z.string().trim().min(1).max(255),
  signature: z.string().max(MAX_SIGNATURE_DATA_URL_LENGTH).refine(isSignaturePng),
  locale: z.enum(supportedLocales),
});

export type StorefrontAvailabilityInput = z.infer<typeof storefrontAvailabilityInputSchema>;
export type StorefrontResolveCombinationInput = z.infer<
  typeof storefrontResolveCombinationInputSchema
>;
export type StorefrontCartResolveInput = z.infer<typeof storefrontCartResolveInputSchema>;
export type StorefrontAvailabilityOutput = z.infer<typeof storefrontAvailabilityOutputSchema>;
export type StorefrontProductAvailability = z.infer<typeof storefrontProductAvailabilitySchema>;
export type StorefrontResolveCombinationOutput = z.infer<
  typeof storefrontResolveCombinationOutputSchema
>;
export type StorefrontCartLineResolution = z.infer<typeof storefrontCartLineResolutionSchema>;
export type StorefrontCartResolveOutput = z.infer<typeof storefrontCartResolveOutputSchema>;
export type ReservationSignOutput = z.infer<typeof reservationSignOutputSchema>;
export type DashboardReservationGetByIdInput = z.infer<
  typeof dashboardReservationGetByIdInputSchema
>;
export type DashboardReservationUpdateBillingInput = z.infer<
  typeof dashboardReservationUpdateBillingInputSchema
>;
export type DashboardReservationGetAvailableUnitsInput = z.infer<
  typeof dashboardReservationGetAvailableUnitsInputSchema
>;
export type DashboardReservationAssignUnitsInput = z.infer<
  typeof dashboardReservationAssignUnitsInputSchema
>;
export type DashboardReservationRequestPaymentInput = z.infer<
  typeof dashboardReservationRequestPaymentInputSchema
>;
export type DashboardReservationGetPaymentMethodInput = z.infer<
  typeof dashboardReservationGetPaymentMethodInputSchema
>;
export type DashboardReservationRecordPaymentInput = z.infer<
  typeof dashboardReservationRecordPaymentInputSchema
>;
export type DashboardReservationRefundManualPaymentInput = z.infer<
  typeof dashboardReservationRefundManualPaymentInputSchema
>;
export type DashboardReservationDeletePaymentInput = z.infer<
  typeof dashboardReservationDeletePaymentInputSchema
>;
export type DashboardReservationReturnDepositInput = z.infer<
  typeof dashboardReservationReturnDepositInputSchema
>;
export type DashboardReservationRecordDamageInput = z.infer<
  typeof dashboardReservationRecordDamageInputSchema
>;
export type DashboardReservationCreateDepositHoldInput = z.infer<
  typeof dashboardReservationCreateDepositHoldInputSchema
>;
export type DashboardReservationCaptureDepositHoldInput = z.infer<
  typeof dashboardReservationCaptureDepositHoldInputSchema
>;
export type DashboardReservationReleaseDepositHoldInput = z.infer<
  typeof dashboardReservationReleaseDepositHoldInputSchema
>;
export type DashboardReservationSendReservationEmailInput = z.infer<
  typeof dashboardReservationSendReservationEmailInputSchema
>;
export type DashboardReservationGetEmailRenderContextInput = z.infer<
  typeof dashboardReservationGetEmailRenderContextInputSchema
>;
export type DashboardReservationSendModificationEmailInput = z.infer<
  typeof dashboardReservationSendModificationEmailInputSchema
>;
export type DashboardReservationSendAccessLinkInput = z.infer<
  typeof dashboardReservationSendAccessLinkInputSchema
>;
export type DashboardReservationSendAccessLinkSmsInput = z.infer<
  typeof dashboardReservationSendAccessLinkSmsInputSchema
>;
export type DashboardReservationUpdateReservationInput = z.infer<
  typeof dashboardReservationUpdateReservationInputSchema
>;
export type DashboardReservationCreateManualReservationInput = z.infer<
  typeof dashboardReservationCreateManualReservationInputSchema
>;
export type UpdateOnlineStoreInput = z.infer<typeof updateOnlineStoreInputSchema>;
/** What the client sends: the same slices before the schema's transforms run. */
export type UpdateOnlineStoreClientInput = z.input<typeof updateOnlineStoreInputSchema>;
export type DashboardIntegrationsGetTulipStateInput = z.infer<
  typeof dashboardIntegrationsGetTulipStateInputSchema
>;
export type DashboardIntegrationsListCatalogInput = z.infer<
  typeof dashboardIntegrationsListCatalogInputSchema
>;
export type DashboardIntegrationsListCategoryInput = z.infer<
  typeof dashboardIntegrationsListCategoryInputSchema
>;
export type DashboardIntegrationsGetDetailInput = z.infer<
  typeof dashboardIntegrationsGetDetailInputSchema
>;
export type DashboardIntegrationsSetEnabledInput = z.infer<
  typeof dashboardIntegrationsSetEnabledInputSchema
>;
export type DashboardIntegrationsGetCalendarStateInput = z.infer<
  typeof dashboardIntegrationsGetCalendarStateInputSchema
>;
export type DashboardIntegrationsUpdateGoogleCalendarSettingsInput = z.infer<
  typeof dashboardIntegrationsUpdateGoogleCalendarSettingsInputSchema
>;
export type DashboardIntegrationsResyncGoogleCalendarInput = z.infer<
  typeof dashboardIntegrationsResyncGoogleCalendarInputSchema
>;
export type DashboardIntegrationsDisconnectGoogleCalendarInput = z.infer<
  typeof dashboardIntegrationsDisconnectGoogleCalendarInputSchema
>;
export type DashboardIntegrationsConnectTulipInput = z.infer<
  typeof dashboardIntegrationsConnectTulipInputSchema
>;
export type DashboardIntegrationsUpdateTulipConfigurationInput = z.infer<
  typeof dashboardIntegrationsUpdateTulipConfigurationInputSchema
>;
export type DashboardIntegrationsUpsertTulipProductMappingInput = z.infer<
  typeof dashboardIntegrationsUpsertTulipProductMappingInputSchema
>;
export type DashboardIntegrationsPushTulipProductUpdateInput = z.infer<
  typeof dashboardIntegrationsPushTulipProductUpdateInputSchema
>;
export type DashboardIntegrationsCreateTulipProductInput = z.infer<
  typeof dashboardIntegrationsCreateTulipProductInputSchema
>;
export type DashboardIntegrationsDisconnectTulipInput = z.infer<
  typeof dashboardIntegrationsDisconnectTulipInputSchema
>;
export type AddressAutocompleteInput = z.infer<typeof addressAutocompleteInputSchema>;
export type AddressDetailsInput = z.infer<typeof addressDetailsInputSchema>;
export type AddressReverseGeocodeInput = z.infer<typeof addressReverseGeocodeInputSchema>;
export type RouteDistanceInput = z.infer<typeof routeDistanceInputSchema>;
export type ReservationSignInput = z.infer<typeof reservationSignInputSchema>;
export type SigningLinkSubmitInput = z.infer<typeof signingLinkSubmitSchema>;
