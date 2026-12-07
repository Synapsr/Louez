import { formatStoreDate } from "@/lib/utils/store-date";

export interface QuoteRequestHrefInput {
  productSlug: string;
  productName: string;
  startDate?: Date | null;
  endDate?: Date | null;
  quantity?: number;
}

export interface ParsedQuoteRequest {
  productSlug: string | null;
  productName: string;
  from: Date | null;
  to: Date | null;
  quantity: number | null;
}

export interface QuotePrefillLabels {
  intro: string;
  product: string;
  quantity: string;
  period: string;
}

const MAX_PRODUCT_NAME_LENGTH = 160;
const MAX_PRODUCT_SLUG_LENGTH = 160;
const MAX_QUANTITY = 999;

/** Strips control chars and angle brackets so URL params stay plain text. */
const sanitizePlainText = (value: string | null | undefined, maxLength: number): string | null => {
  if (!value) return null;
  const cleaned = value
    .replace(/[\p{Cc}<>]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
  return cleaned.length > 0 ? cleaned : null;
};

const firstParam = (
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
): string | null => {
  const raw = searchParams[key];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" ? value : null;
};

const parseIsoDate = (raw: string | null): Date | null => {
  if (!raw || raw.length > 40) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
};

const parsePositiveInt = (raw: string | null): number | null => {
  if (!raw || !/^\d{1,4}$/.test(raw.trim())) return null;
  const value = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(value) || value < 1) return null;
  return Math.min(value, MAX_QUANTITY);
};

/** Builds the storefront `/contact` href carrying the visitor's product selection for a quote. */
export const buildQuoteRequestHref = ({
  productSlug,
  productName,
  startDate,
  endDate,
  quantity,
}: QuoteRequestHrefInput): string => {
  const params = new URLSearchParams();
  const slug = sanitizePlainText(productSlug, MAX_PRODUCT_SLUG_LENGTH);
  const name = sanitizePlainText(productName, MAX_PRODUCT_NAME_LENGTH);

  if (slug) params.set("product", slug);
  if (name) params.set("productName", name);
  if (startDate && !Number.isNaN(startDate.getTime())) {
    params.set("from", startDate.toISOString());
  }
  if (endDate && !Number.isNaN(endDate.getTime())) {
    params.set("to", endDate.toISOString());
  }
  if (typeof quantity === "number" && Number.isInteger(quantity) && quantity >= 1) {
    params.set("qty", String(Math.min(quantity, MAX_QUANTITY)));
  }

  const query = params.toString();
  return query ? `/contact?${query}` : "/contact";
};

/** Extracts a sanitized quote request from `/contact` query parameters, or `null` when absent. */
export const parseQuoteRequestParams = (
  searchParams: Record<string, string | string[] | undefined>,
): ParsedQuoteRequest | null => {
  const productSlug = sanitizePlainText(
    firstParam(searchParams, "product"),
    MAX_PRODUCT_SLUG_LENGTH,
  );
  const productName = sanitizePlainText(
    firstParam(searchParams, "productName"),
    MAX_PRODUCT_NAME_LENGTH,
  );
  const effectiveName = productName ?? productSlug;
  if (!effectiveName) return null;

  const from = parseIsoDate(firstParam(searchParams, "from"));
  const to = parseIsoDate(firstParam(searchParams, "to"));
  const validRange = from && to && to.getTime() >= from.getTime();

  return {
    productSlug,
    productName: effectiveName,
    from: validRange ? from : null,
    to: validRange ? to : null,
    quantity: parsePositiveInt(firstParam(searchParams, "qty")),
  };
};

/** Formats a plain-text prefill message for the contact textarea (never HTML). */
export const formatQuoteRequestMessage = (
  request: ParsedQuoteRequest,
  labels: QuotePrefillLabels,
  options: { locale: string; timezone?: string },
): string => {
  const lines = [labels.intro, `- ${labels.product}: ${request.productName}`];

  if (request.quantity !== null) {
    lines.push(`- ${labels.quantity}: ${request.quantity}`);
  }

  if (request.from && request.to) {
    const startLabel = formatStoreDate(request.from, options.timezone, "d MMM yyyy", options.locale);
    const endLabel = formatStoreDate(request.to, options.timezone, "d MMM yyyy", options.locale);
    const periodLabel = startLabel === endLabel ? startLabel : `${startLabel} – ${endLabel}`;
    lines.push(`- ${labels.period}: ${periodLabel}`);
  }

  return lines.join("\n");
};
