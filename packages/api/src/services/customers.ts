import {
  apiEffects,
  customerCommunicationPreferences,
  customerFieldValues,
  customers,
  customerSessions,
  db,
  lockCustomerRow,
  lockStoreRow,
  reservations,
} from "@louez/db";
import type {
  CustomerFieldDefinition,
  CustomerFieldValues,
  ResolvedCustomerProfileSettings,
  StoreSettings,
} from "@louez/types";
import { normalizeCustomerSocialLinks } from "@louez/utils";
import {
  resolveCustomerProfileSettings,
  validateCustomerFieldValues,
  type CustomerInput,
} from "@louez/validations";
import { and, count, eq } from "drizzle-orm";

import { customerErrors, type CustomerEmailOwner } from "../contracts/customers";
import { listCustomerFieldDefinitions, saveCustomerFieldValues } from "./customer-fields";
import {
  getCustomerProfileValues,
  lockCustomerProfileValues,
  recordProfileValuesChange,
} from "./customer-profile-fields";
import { resolveCustomerCompanyFields } from "./customer-tools";

/**
 * The store's customers, written from every surface: the dashboard's
 * procedures, the MCP tools and the in-app assistant. The dashboard sends a
 * whole record, checked against everything the store requires; the agents'
 * tools check what they may name themselves (services/customer-tools.ts), then
 * write through `insertCustomer` and `writeCustomer`.
 */

/** The store a customer belongs to, as the record's checks need it. */
export interface CustomerStore {
  id: string;
  settings: StoreSettings | null;
}

type CustomerColumns = Omit<
  typeof customers.$inferInsert,
  "id" | "storeId" | "createdVia" | "createdAt" | "updatedAt"
>;

/** Profile columns as persisted: blanks become NULL, links are reduced to their stored form. */
function resolveCustomerProfileFields(
  input: Pick<CustomerInput, "birthDate" | "acquisitionSourceDetail" | "socialLinks"> & {
    acquisitionSource?: CustomerInput["acquisitionSource"] | null;
  },
) {
  const source = input.acquisitionSource ?? null;
  return {
    ...(input.birthDate !== undefined ? { birthDate: input.birthDate || null } : {}),
    ...(input.acquisitionSource !== undefined ? { acquisitionSource: source } : {}),
    ...(input.acquisitionSourceDetail !== undefined || input.acquisitionSource !== undefined
      ? { acquisitionSourceDetail: source ? input.acquisitionSourceDetail?.trim() || null : null }
      : {}),
    ...(input.socialLinks !== undefined
      ? { socialLinks: normalizeCustomerSocialLinks(input.socialLinks) }
      : {}),
  };
}

/** The store's customer already holding this e-mail, if any, named as the list names them. */
export async function findCustomerEmailOwner(
  storeId: string,
  email: string,
): Promise<CustomerEmailOwner | null> {
  const owner = await db.query.customers.findFirst({
    columns: { id: true, customerType: true, firstName: true, lastName: true, companyName: true },
    where: and(eq(customers.storeId, storeId), eq(customers.email, email)),
  });
  if (!owner) return null;
  const name =
    owner.customerType === "business" && owner.companyName
      ? owner.companyName
      : `${owner.firstName} ${owner.lastName}`.trim();
  return { id: owner.id, name };
}

/** The store may require a birth date or an origin: the form says so, the server makes sure. */
function hasMissingRequiredProfileField(
  settings: ResolvedCustomerProfileSettings,
  record: Pick<CustomerInput, "birthDate" | "acquisitionSource">,
) {
  return (
    (settings.birthDate.visibility === "required" && !record.birthDate) ||
    (settings.acquisitionSource.visibility === "required" && !record.acquisitionSource)
  );
}

function assertRequiredProfileFields(store: CustomerStore, record: CustomerInput) {
  const settings = resolveCustomerProfileSettings(store.settings?.customerProfile);
  if (hasMissingRequiredProfileField(settings, record)) throw customerErrors.fieldsInvalid([]);
}

/** Submitted custom values checked against the store's own definitions. */
async function checkCustomFields(
  storeId: string,
  customerType: CustomerInput["customerType"],
  submitted: CustomerFieldValues | undefined,
) {
  const definitions = await listCustomerFieldDefinitions(storeId, {
    activeOnly: true,
    scope: "customer",
  });
  const { values, issues } = validateCustomerFieldValues({
    definitions,
    values: submitted,
    customerType,
    partial: false,
  });
  if (issues.length > 0) throw customerErrors.fieldsInvalid(issues);
  return { definitions, values };
}

/** Adds a checked customer with their custom values, in one transaction. */
export async function insertCustomer(input: {
  storeId: string;
  columns: CustomerColumns;
  createdVia: NonNullable<(typeof customers.$inferInsert)["createdVia"]>;
  values: CustomerFieldValues;
  definitions: readonly CustomerFieldDefinition[];
}): Promise<string> {
  return db.transaction(async (tx) => {
    const [customer] = await tx
      .insert(customers)
      .values({ ...input.columns, storeId: input.storeId, createdVia: input.createdVia })
      .$returningId();
    await saveCustomerFieldValues(tx, {
      storeId: input.storeId,
      customerId: customer.id,
      values: input.values,
      definitions: input.definitions,
    });
    return customer.id;
  });
}

/** Writes checked changes to a customer of the store with their custom values, in one transaction. */
export async function writeCustomer(input: {
  storeId: string;
  customerId: string;
  columns: Partial<CustomerColumns>;
  values: CustomerFieldValues;
  definitions: readonly CustomerFieldDefinition[];
}): Promise<void> {
  const { storeId, customerId } = input;
  await db.transaction(async (tx) => {
    // The native values as they stood, under the customer's lock: a required one changed
    // is counted on the reservations it concerns.
    const profileBefore = await lockCustomerProfileValues(tx, storeId, customerId);
    if (Object.keys(input.columns).length > 0) {
      await tx
        .update(customers)
        .set({ ...input.columns, updatedAt: new Date() })
        .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)));
    }
    await recordProfileValuesChange(tx, {
      storeId,
      customerId,
      before: profileBefore,
      after: await getCustomerProfileValues(storeId, customerId, tx),
    });
    await saveCustomerFieldValues(tx, {
      storeId,
      customerId,
      values: input.values,
      definitions: input.definitions,
    });
  });
}

/** Adds a customer from the dashboard's form. */
export async function createCustomer(
  store: CustomerStore,
  record: CustomerInput,
): Promise<{ customerId: string }> {
  assertRequiredProfileFields(store, record);
  const { customFields, ...columns } = record;

  const emailOwner = await findCustomerEmailOwner(store.id, columns.email);
  if (emailOwner) throw customerErrors.emailTaken(emailOwner);

  const { definitions, values } = await checkCustomFields(
    store.id,
    columns.customerType,
    customFields,
  );
  const customerId = await insertCustomer({
    storeId: store.id,
    columns: {
      ...columns,
      ...resolveCustomerCompanyFields({
        customerType: columns.customerType,
        country: columns.country,
        companyNumber: columns.companyNumber,
        vatNumber: columns.vatNumber,
      }),
      ...resolveCustomerProfileFields(columns),
    },
    createdVia: "dashboard",
    values,
    definitions,
  });
  return { customerId };
}

/**
 * Saves the whole record from its own form but its notes, which save on their
 * own (`updateCustomerNotes`): a blank field clears the column.
 */
export async function updateCustomer(
  store: CustomerStore,
  customerId: string,
  record: CustomerInput,
): Promise<void> {
  assertRequiredProfileFields(store, record);
  // The notes are left out: they save on their own, whatever else the record lacks.
  const { customFields, notes: _notes, ...columns } = record;

  const existing = await db.query.customers.findFirst({
    columns: { id: true, email: true },
    where: and(eq(customers.id, customerId), eq(customers.storeId, store.id)),
  });
  if (!existing) throw customerErrors.notFound(customerId);

  if (columns.email !== existing.email) {
    const emailOwner = await findCustomerEmailOwner(store.id, columns.email);
    if (emailOwner) throw customerErrors.emailTaken(emailOwner);
  }

  const { definitions, values } = await checkCustomFields(
    store.id,
    columns.customerType,
    customFields,
  );
  await writeCustomer({
    storeId: store.id,
    customerId,
    columns: {
      ...columns,
      companyName: columns.companyName ?? null,
      phone: columns.phone ?? null,
      address: columns.address ?? null,
      city: columns.city ?? null,
      postalCode: columns.postalCode ?? null,
      country: columns.country ?? null,
      ...resolveCustomerCompanyFields({
        customerType: columns.customerType,
        country: columns.country,
        companyNumber: columns.companyNumber,
        vatNumber: columns.vatNumber,
      }),
      ...resolveCustomerProfileFields({
        birthDate: columns.birthDate ?? "",
        acquisitionSource: columns.acquisitionSource ?? null,
        acquisitionSourceDetail: columns.acquisitionSourceDetail ?? "",
        socialLinks: columns.socialLinks ?? {},
      }),
    },
    values,
    definitions,
  });
}

/**
 * The notes alone: a note is written down whatever the rest of the record
 * lacks (a required field added since, an old phone format).
 */
export async function updateCustomerNotes(
  storeId: string,
  customerId: string,
  notes: string,
): Promise<void> {
  const own = and(eq(customers.id, customerId), eq(customers.storeId, storeId));
  const existing = await db.query.customers.findFirst({ columns: { id: true }, where: own });
  if (!existing) throw customerErrors.notFound(customerId);
  await db
    .update(customers)
    .set({ notes: notes.trim() === "" ? null : notes, updatedAt: new Date() })
    .where(own);
}

/**
 * Deletes a customer who holds no reservation, with what hangs on them.
 *
 * Decided and done under the customer's lock, in the lock order of every
 * writer that touches a customer and the outbox (docs/code-review/04-data-layer.md):
 * the store row, then the customer, then what hangs on the customer. A
 * reservation created for them meanwhile (reservations.create takes the same
 * two locks first) is seen here, and refuses the deletion.
 */
export async function deleteCustomer(storeId: string, customerId: string): Promise<void> {
  const own = and(eq(customers.id, customerId), eq(customers.storeId, storeId));
  await db.transaction(async (tx) => {
    if (!(await lockStoreRow(tx, storeId))) throw customerErrors.notFound(customerId);
    await lockCustomerRow(tx, customerId);
    const [locked] = await tx.select({ id: customers.id }).from(customers).where(own);
    if (!locked) throw customerErrors.notFound(customerId);

    const [held] = await tx
      .select({ count: count() })
      .from(reservations)
      .where(eq(reservations.customerId, customerId));
    if (held && held.count > 0) throw customerErrors.hasReservations(customerId);

    // Nothing references these rows once the customer is gone, and they hold personal data.
    await tx
      .delete(customerFieldValues)
      .where(
        and(
          eq(customerFieldValues.storeId, storeId),
          eq(customerFieldValues.customerId, customerId),
        ),
      );
    await tx.delete(customerSessions).where(eq(customerSessions.customerId, customerId));
    // Messages still queued for this customer name and reach them.
    await tx
      .delete(apiEffects)
      .where(and(eq(apiEffects.storeId, storeId), eq(apiEffects.customerId, customerId)));
    await tx
      .delete(customerCommunicationPreferences)
      .where(
        and(
          eq(customerCommunicationPreferences.customerId, customerId),
          eq(customerCommunicationPreferences.storeId, storeId),
        ),
      );
    await tx.delete(customers).where(own);
  });
}
