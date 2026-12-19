"use server";

import {
  listCustomerFieldDefinitions,
  saveCustomerFieldValues,
} from "@louez/api/services/customer-fields";
import {
  getCustomerProfileValues,
  lockCustomerProfileValues,
  recordProfileValuesChange,
} from "@louez/api/services/customer-profile-fields";
import {
  customerCommunicationPreferences,
  customerFieldValues,
  customerSessions,
  apiEffects,
  customers,
  db,
  lockCustomerRow,
  lockStoreRow,
  reservations,
} from "@louez/db";
import type { CustomerFieldValues, ResolvedCustomerProfileSettings } from "@louez/types";
import { normalizeCustomerSocialLinks } from "@louez/utils";
import {
  customerSchema,
  digitsOnly,
  isValidCompanyNumber,
  resolveCompanyNumberScheme,
  resolveCustomerProfileSettings,
  validateCustomerFieldValues,
  type CustomerInput,
} from "@louez/validations";
import { and, count, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { notifyCustomerCreated } from "@/lib/discord/platform-notifications";
import { log } from "@/lib/evlog";
import { getCurrentStore } from "@/lib/store-context";

async function getStoreId() {
  const store = await getCurrentStore();

  if (!store) {
    throw new Error("errors.storeNotFound");
  }

  return store.id;
}

/**
 * Company identifiers as they must be persisted.
 *
 * The scheme is always derived from the customer's country — never read from
 * the submitted payload — so it can't contradict the number it labels, and
 * both identifiers are dropped when the customer is not a business. A number
 * that doesn't match its country's format is kept as typed but gets no scheme:
 * the invoice then degrades to B2C instead of being transmitted with a bogus
 * identifier.
 */
function resolveCustomerCompanyFields(
  validated: Pick<CustomerInput, "customerType" | "country" | "companyNumber" | "vatNumber">,
) {
  if (validated.customerType !== "business") {
    return { companyNumber: null, companyNumberScheme: null, vatNumber: null };
  }

  const country = validated.country ?? "";
  const raw = validated.companyNumber?.trim() ?? "";
  const isUsable = raw.length > 0 && isValidCompanyNumber(country, raw);
  const scheme = isUsable ? resolveCompanyNumberScheme(country) : null;
  // FR/BE identifiers are pure digits; elsewhere keep what was typed.
  const companyNumber = scheme ? digitsOnly(raw) : raw;
  const vatNumber = validated.vatNumber?.replace(/\s/g, "").toUpperCase() ?? "";

  return {
    companyNumber: companyNumber.length > 0 ? companyNumber : null,
    companyNumberScheme: scheme,
    vatNumber: vatNumber.length > 0 ? vatNumber : null,
  };
}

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

/**
 * The store's customer already holding this e-mail, if any, named as the list
 * names them: the form points at their record rather than at a bare refusal.
 */
async function findEmailOwner(storeId: string, email: string) {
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
  validated: Pick<CustomerInput, "birthDate" | "acquisitionSource">,
) {
  return (
    (settings.birthDate.visibility === "required" && !validated.birthDate) ||
    (settings.acquisitionSource.visibility === "required" && !validated.acquisitionSource)
  );
}

/** Submitted custom values checked against the store's own definitions. */
async function checkCustomFields(params: {
  storeId: string;
  customerType: "individual" | "business";
  values: CustomerFieldValues | undefined;
  partial: boolean;
}) {
  const definitions = await listCustomerFieldDefinitions(params.storeId, {
    activeOnly: true,
    scope: "customer",
  });
  const { values, issues } = validateCustomerFieldValues({
    definitions,
    values: params.values,
    customerType: params.customerType,
    partial: params.partial,
  });
  return { definitions, values, issues };
}

export async function createCustomer(data: CustomerInput) {
  try {
    const store = await getCurrentStore();
    if (!store) return { error: "errors.storeNotFound" };

    const { customFields, ...validated } = customerSchema.parse(data);

    const profileSettings = resolveCustomerProfileSettings(store.settings?.customerProfile);
    if (hasMissingRequiredProfileField(profileSettings, validated)) {
      return { error: "errors.customFieldsInvalid" };
    }

    const emailOwner = await findEmailOwner(store.id, validated.email);
    if (emailOwner) {
      return { error: "errors.emailAlreadyExists", emailOwner };
    }

    const fields = await checkCustomFields({
      storeId: store.id,
      customerType: validated.customerType,
      values: customFields,
      partial: false,
    });
    if (fields.issues.length > 0) {
      return { error: "errors.customFieldsInvalid", fieldIssues: fields.issues };
    }

    const customerId = await db.transaction(async (tx) => {
      const [customer] = await tx
        .insert(customers)
        .values({
          storeId: store.id,
          ...validated,
          ...resolveCustomerCompanyFields(validated),
          ...resolveCustomerProfileFields(validated),
          createdVia: "dashboard",
        })
        .$returningId();

      await saveCustomerFieldValues(tx, {
        storeId: store.id,
        customerId: customer.id,
        values: fields.values,
        definitions: fields.definitions,
      });
      return customer.id;
    });

    notifyCustomerCreated(
      { id: store.id, name: store.name, slug: store.slug },
      { firstName: validated.firstName, lastName: validated.lastName, email: validated.email },
    ).catch(() => {});

    revalidatePath("/dashboard/customers");
    return { success: true, customerId };
  } catch (error) {
    log.error(
      "customers",
      `create failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { error: "errors.createCustomerError" };
  }
}

/**
 * Saves the whole record from its own form but its notes, which save on their
 * own (`updateCustomerNotes`): a blank field clears the column.
 */
export async function updateCustomer(customerId: string, data: CustomerInput) {
  try {
    const store = await getCurrentStore();
    if (!store) return { error: "errors.storeNotFound" };
    const storeId = store.id;
    // The notes are left out: they save on their own, whatever else the record lacks.
    const { customFields, notes: _notes, ...validated } = customerSchema.parse(data);

    const profileSettings = resolveCustomerProfileSettings(store.settings?.customerProfile);
    if (hasMissingRequiredProfileField(profileSettings, validated)) {
      return { error: "errors.customFieldsInvalid" };
    }

    // Check if customer exists and belongs to store
    const existingCustomer = await db.query.customers.findFirst({
      columns: { id: true, email: true },
      where: and(eq(customers.id, customerId), eq(customers.storeId, storeId)),
    });

    if (!existingCustomer) {
      return { error: "errors.customerNotFound" };
    }

    if (validated.email !== existingCustomer.email) {
      const emailOwner = await findEmailOwner(storeId, validated.email);
      if (emailOwner) {
        return { error: "errors.emailAlreadyExists", emailOwner };
      }
    }

    const fields = await checkCustomFields({
      storeId,
      customerType: validated.customerType,
      values: customFields,
      partial: false,
    });
    if (fields.issues.length > 0) {
      return { error: "errors.customFieldsInvalid", fieldIssues: fields.issues };
    }

    await db.transaction(async (tx) => {
      // The native values as they stood, under the customer's lock: a required one changed
      // is counted on the reservations it concerns.
      const profileBefore = await lockCustomerProfileValues(tx, storeId, customerId);
      await tx
        .update(customers)
        .set({
          ...validated,
          companyName: validated.companyName ?? null,
          phone: validated.phone ?? null,
          address: validated.address ?? null,
          city: validated.city ?? null,
          postalCode: validated.postalCode ?? null,
          country: validated.country ?? null,
          ...resolveCustomerCompanyFields(validated),
          ...resolveCustomerProfileFields({
            birthDate: validated.birthDate ?? "",
            acquisitionSource: validated.acquisitionSource ?? null,
            acquisitionSourceDetail: validated.acquisitionSourceDetail ?? "",
            socialLinks: validated.socialLinks ?? {},
          }),
          updatedAt: new Date(),
        })
        .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)));
      await recordProfileValuesChange(tx, {
        storeId,
        customerId,
        before: profileBefore,
        after: await getCustomerProfileValues(storeId, customerId, tx),
      });

      await saveCustomerFieldValues(tx, {
        storeId,
        customerId,
        values: fields.values,
        definitions: fields.definitions,
      });
    });

    revalidatePath("/dashboard/customers");
    revalidatePath(`/dashboard/customers/${customerId}`);
    return { success: true };
  } catch (error) {
    log.error(
      "customers",
      `update failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { error: "errors.updateCustomerError" };
  }
}

/**
 * The notes alone, as in prod: a note is written down whatever the rest of
 * the record lacks (a required field added since, an old phone format).
 */
export async function updateCustomerNotes(customerId: string, notes: string) {
  try {
    const storeId = await getStoreId();

    const existingCustomer = await db.query.customers.findFirst({
      columns: { id: true },
      where: and(eq(customers.id, customerId), eq(customers.storeId, storeId)),
    });
    if (!existingCustomer) {
      return { error: "errors.customerNotFound" };
    }

    const trimmed = notes.trim();
    await db
      .update(customers)
      .set({ notes: trimmed === "" ? null : notes, updatedAt: new Date() })
      .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)));

    revalidatePath(`/dashboard/customers/${customerId}`);
    return { success: true };
  } catch (error) {
    log.error(
      "customers",
      `notes update failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { error: "errors.updateNotesError" };
  }
}

export async function deleteCustomer(customerId: string) {
  try {
    const storeId = await getStoreId();

    // Decided and done under the customer's lock, in the lock order of every
    // writer that touches a customer and the outbox (docs/code-review/04-data-layer.md):
    // the store row, then the customer, then what hangs on the customer. A
    // reservation created for them meanwhile (reservations.create takes the same
    // two locks first) is seen here, and refuses the deletion.
    const refused = await db.transaction(async (tx) => {
      if (!(await lockStoreRow(tx, storeId))) return "errors.customerNotFound";
      await lockCustomerRow(tx, customerId);
      const [locked] = await tx
        .select({ id: customers.id })
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)));
      if (!locked) return "errors.customerNotFound";

      const reservationCount = await tx
        .select({ count: count() })
        .from(reservations)
        .where(eq(reservations.customerId, customerId));
      if (reservationCount[0]?.count > 0) return "errors.customerHasReservations";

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
      await tx
        .delete(customers)
        .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)));
      return null;
    });
    if (refused) return { error: refused };

    revalidatePath("/dashboard/customers");
    return { success: true };
  } catch (error) {
    log.error(
      "customers",
      `delete failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { error: "errors.deleteCustomerError" };
  }
}
