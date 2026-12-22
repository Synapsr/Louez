import {
  db,
  customers,
  excludeTestCustomers,
  excludeTestReservations,
  isStripeRefundPaymentSql,
  payments,
  reservations,
  stores,
} from "@louez/db";
import { CUSTOMER_ACQUISITION_SOURCES, CUSTOMER_CREATED_VIA } from "@louez/types";
import { customerFieldDefinitionSchema, customerFieldValuesSchema } from "@louez/validations";
import { and, count, desc, eq, exists, gte, lt, or, sql } from "drizzle-orm";
import type { SQL, SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import { z } from "zod";

import {
  createCustomerInput,
  createCustomerOutput,
  customerErrors,
  customerWriteOutput,
  deleteCustomerInput,
  updateCustomerInput,
  updateCustomerNotesInput,
} from "../../contracts/customers";
import { dashboardProcedure } from "../../procedures";
import {
  getCustomerFieldValuesByCustomer,
  listCustomerFieldDefinitions,
} from "../../services/customer-fields";
import { customerSearchCondition } from "../../services/customer-search";
import {
  createCustomer,
  deleteCustomer,
  updateCustomer,
  updateCustomerNotes,
} from "../../services/customers";
import type { ProductContext } from "./product-context";
import { sessionStoreProcedure } from "./session-procedures";
import { settingsActor } from "./settings-context";

const DEFAULT_PAGE_SIZE = 25;

const listInputSchema = z.object({
  // A longer query (a pasted paragraph) is cut, not refused: « no results » rather than an error.
  search: z
    .string()
    .transform((value) => value.slice(0, 100))
    .optional(),
  sort: z.enum(["recent", "name", "reservations", "spent"]).optional(),
  type: z.enum(["all", "individual", "business"]).optional(),
  source: z.enum(CUSTOMER_ACQUISITION_SOURCES).optional(),
  channel: z.enum(CUSTOMER_CREATED_VIA).optional(),
  /** Creation day bounds, as instants computed by the caller in the store's timezone. */
  createdFrom: z.coerce.date().optional(),
  createdTo: z.coerce.date().optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.literal([25, 50, 100]).optional(),
});

const listOutputSchema = z.object({
  customers: z.array(
    z.object({
      id: z.string(),
      customerType: z.enum(["individual", "business"]),
      email: z.string(),
      firstName: z.string(),
      lastName: z.string(),
      companyName: z.string().nullable(),
      phone: z.string().nullable(),
      city: z.string().nullable(),
      createdAt: z.date(),
      reservationCount: z.number(),
      /** The rental payments received, refunds subtracted (`rentalPaidByReservation`). */
      totalSpent: z.string(),
      lastReservation: z.date().nullable(),
      /** Values of the fields flagged "show in list". */
      customFields: customerFieldValuesSchema,
    }),
  ),
  /** Fields flagged "show in list", in display order. */
  listFields: z.array(customerFieldDefinitionSchema),
  /** Customers matching the filters. */
  filteredCount: z.number(),
  /** Every customer of the store, filters aside: what plan limits count. */
  totalCount: z.number(),
  page: z.number(),
  pageSize: z.number(),
});

/**
 * What each reservation of the store has received for its rental, as
 * `getRentalPaid` (@louez/utils) reads it: the completed rental payments in
 * the reservation's currency, net of the completed refunds linked to them,
 * never below zero. A customer's "Total dépensé" is their sum, here and on
 * their record (`util.customer-stats.ts`): change one, change the other.
 */
const rentalPaidByReservation = (storeId: string, storeCurrency: string) => {
  const original = alias(payments, "original_payment");
  const reservationCurrency = sql`UPPER(COALESCE(NULLIF(${reservations.currency}, ''), ${storeCurrency}))`;
  // `isPaymentInCurrency`: only a Stripe payment states its own currency.
  const inCurrency = (row: { method: SQLWrapper; currency: SQLWrapper }) =>
    sql`(${row.method} <> 'stripe' OR NULLIF(${row.currency}, '') IS NULL OR UPPER(${row.currency}) = ${reservationCurrency})`;
  return db
    .select({
      reservationId: payments.reservationId,
      amount: sql<string>`GREATEST(0, SUM(CASE
        WHEN ${isStripeRefundPaymentSql()} THEN 0
        WHEN ${payments.refundOfPaymentId} IS NULL THEN CASE
          WHEN ${payments.type} = 'rental' AND ${inCurrency(payments)} THEN ${payments.amount}
          ELSE 0 END
        WHEN ${original.type} = 'rental' AND ${original.status} = 'completed'
          AND ${inCurrency(original)} THEN -${payments.amount}
        ELSE 0 END))`.as("rental_paid_amount"),
    })
    .from(payments)
    .innerJoin(reservations, eq(payments.reservationId, reservations.id))
    .leftJoin(
      original,
      and(
        eq(payments.refundOfPaymentId, original.id),
        eq(payments.reservationId, original.reservationId),
      ),
    )
    .where(and(eq(reservations.storeId, storeId), eq(payments.status, "completed")))
    .groupBy(payments.reservationId)
    .as("rental_paid");
};

/** The store's currency, which a reservation without one of its own was taken in. */
const storeCurrency = async (storeId: string) => {
  const store = await db.query.stores.findFirst({
    where: eq(stores.id, storeId),
    columns: { settings: true },
  });
  return store?.settings?.currency ?? "EUR";
};

/**
 * The customers that match `where`, one row each, with their reservations
 * counted and what those received summed. The list and the one-customer read
 * share it, so a customer's figures are the same in both.
 */
const selectCustomersWithStats = (storeId: string, currency: string, where: SQL | undefined) => {
  const rentalPaid = rentalPaidByReservation(storeId, currency);
  const totalSpent = sql<string>`COALESCE(SUM(${rentalPaid.amount}), 0)`;
  const query = db
    .select({
      id: customers.id,
      customerType: customers.customerType,
      email: customers.email,
      firstName: customers.firstName,
      lastName: customers.lastName,
      companyName: customers.companyName,
      phone: customers.phone,
      city: customers.city,
      createdAt: customers.createdAt,
      reservationCount: count(reservations.id),
      totalSpent,
      // The column reads "Dernière réservation": when the last one was made.
      lastReservation: sql<Date | null>`MAX(${reservations.createdAt})`,
    })
    .from(customers)
    .leftJoin(
      reservations,
      and(
        eq(reservations.customerId, customers.id),
        eq(reservations.storeId, storeId),
        // A test reservation counts only on its test customer.
        or(eq(customers.isTest, true), excludeTestReservations()),
      ),
    )
    .leftJoin(rentalPaid, eq(rentalPaid.reservationId, reservations.id))
    .where(where)
    .groupBy(customers.id)
    .$dynamic();
  return { query, totalSpent };
};

const list = dashboardProcedure
  .input(listInputSchema)
  .output(listOutputSchema)
  .handler(async ({ context, input }) => {
    const storeId = context.store.id;
    const conditions = [eq(customers.storeId, storeId)];

    const search = input.search?.trim();
    if (search) {
      // Name in any order, phone however typed, email, company, searchable custom fields.
      const match = customerSearchCondition(storeId, search);
      if (match) conditions.push(match);
    }

    // A customer counts as business when that is their default identity or
    // when at least one reservation was billed to a company.
    if (input.type === "individual" || input.type === "business") {
      const hasBusinessReservation = exists(
        db
          .select({ id: reservations.id })
          .from(reservations)
          .where(
            and(
              eq(reservations.customerId, customers.id),
              sql`JSON_UNQUOTE(JSON_EXTRACT(${reservations.billingSnapshot}, '$.customerType')) = 'business'`,
            ),
          ),
      );
      const isBusiness = or(eq(customers.customerType, "business"), hasBusinessReservation);
      if (isBusiness) {
        conditions.push(input.type === "business" ? isBusiness : sql`NOT (${isBusiness})`);
      }
    }

    if (input.source) conditions.push(eq(customers.acquisitionSource, input.source));
    if (input.channel) conditions.push(eq(customers.createdVia, input.channel));
    if (input.createdFrom) conditions.push(gte(customers.createdAt, input.createdFrom));
    if (input.createdTo) conditions.push(lt(customers.createdAt, input.createdTo));

    const whereClause = and(...conditions);
    const pageSize = input.pageSize ?? DEFAULT_PAGE_SIZE;
    const page = input.page ?? 1;

    const stats = selectCustomersWithStats(storeId, await storeCurrency(storeId), whereClause);
    const { totalSpent } = stats;
    let query = stats.query;

    switch (input.sort) {
      case "name":
        query = query.orderBy(customers.lastName, customers.firstName, customers.id);
        break;
      case "reservations":
        query = query.orderBy(
          desc(count(reservations.id)),
          desc(customers.createdAt),
          desc(customers.id),
        );
        break;
      case "spent":
        query = query.orderBy(desc(totalSpent), desc(customers.createdAt), desc(customers.id));
        break;
      default:
        query = query.orderBy(desc(customers.createdAt), desc(customers.id));
    }

    const [customerRows, filteredCountResult, totalCountResult, definitions] = await Promise.all([
      query.limit(pageSize).offset((page - 1) * pageSize),
      db.select({ count: count() }).from(customers).where(whereClause),
      // A test customer counts toward no plan limit.
      db
        .select({ count: count() })
        .from(customers)
        .where(and(eq(customers.storeId, storeId), excludeTestCustomers())),
      listCustomerFieldDefinitions(storeId, { activeOnly: true, scope: "customer" }),
    ]);

    const listFields = definitions.filter((definition) => definition.showInList);
    const valuesByCustomer = await getCustomerFieldValuesByCustomer(
      storeId,
      customerRows.map((row) => row.id),
      listFields.map((definition) => definition.id),
    );

    return {
      customers: customerRows.map((row) => ({
        ...row,
        totalSpent: String(row.totalSpent),
        lastReservation: row.lastReservation ? new Date(row.lastReservation) : null,
        customFields: valuesByCustomer.get(row.id) ?? {},
      })),
      listFields,
      filteredCount: filteredCountResult[0]?.count ?? 0,
      totalCount: totalCountResult[0]?.count ?? 0,
      page,
      pageSize,
    };
  });

const getInputSchema = z.object({ id: z.string().min(1).max(64) });

const getOutputSchema = z.object({
  id: z.string(),
  customerType: z.enum(["individual", "business"]),
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  companyName: z.string().nullable(),
  phone: z.string().nullable(),
  createdAt: z.date(),
  reservationCount: z.number(),
  /** As in the list: the rental payments received, refunds subtracted. */
  totalSpent: z.string(),
});

/**
 * One customer of the store with the figures the list shows for them: what a
 * reservation's customer preview reads on hover. An id the store does not
 * have answers `CUSTOMER_NOT_FOUND`.
 */
const get = dashboardProcedure
  .input(getInputSchema)
  .output(getOutputSchema)
  .handler(async ({ context, input }) => {
    const storeId = context.store.id;
    const { query } = selectCustomersWithStats(
      storeId,
      await storeCurrency(storeId),
      and(eq(customers.storeId, storeId), eq(customers.id, input.id)),
    );
    const [row] = await query.limit(1);
    if (!row) {
      throw customerErrors.notFound(input.id);
    }

    return {
      id: row.id,
      customerType: row.customerType,
      email: row.email,
      firstName: row.firstName,
      lastName: row.lastName,
      companyName: row.companyName,
      phone: row.phone,
      createdAt: row.createdAt,
      reservationCount: row.reservationCount,
      totalSpent: String(row.totalSpent),
    };
  });

const WRITE = { domain: "customers", level: "write" } as const;

const customerChanged = (context: ProductContext, customerId: string) =>
  context.ports.afterCommit({
    type: "customer.changed",
    store: settingsActor(context).store,
    customerId,
  });

const create = sessionStoreProcedure("customers.create", WRITE)
  .input(createCustomerInput)
  .output(createCustomerOutput)
  .handler(async ({ context, input }) => {
    const created = await createCustomer(context.store, input);
    context.ports.afterCommit({ type: "customer.created", store: settingsActor(context).store });
    return created;
  });

const update = sessionStoreProcedure("customers.update", WRITE)
  .input(updateCustomerInput)
  .output(customerWriteOutput)
  .handler(async ({ context, input }) => {
    await updateCustomer(context.store, input.customerId, input.record);
    customerChanged(context, input.customerId);
    return { ok: true as const };
  });

const updateNotes = sessionStoreProcedure("customers.updateNotes", WRITE)
  .input(updateCustomerNotesInput)
  .output(customerWriteOutput)
  .handler(async ({ context, input }) => {
    await updateCustomerNotes(context.actor.storeId, input.customerId, input.notes);
    customerChanged(context, input.customerId);
    return { ok: true as const };
  });

/** Any member may delete a customer without reservations: `write`, not the `delete` permission. */
const remove = sessionStoreProcedure("customers.delete", WRITE)
  .meta({ sensitive: "destructive" })
  .input(deleteCustomerInput)
  .output(customerWriteOutput)
  .handler(async ({ context, input }) => {
    await deleteCustomer(context.actor.storeId, input.customerId);
    customerChanged(context, input.customerId);
    return { ok: true as const };
  });

export const dashboardCustomersRouter = {
  list,
  get,
  create,
  update,
  updateNotes,
  delete: remove,
};
