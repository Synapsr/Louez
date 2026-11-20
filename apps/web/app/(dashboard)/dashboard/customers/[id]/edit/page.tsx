import { redirect } from 'next/navigation'

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface EditCustomerPageProps {
  params: Promise<{ id: string }>
}

/** Old links ("Modifier" in the list, bookmarks): the record, its "Modifier le client" Sheet open. */
export default async function EditCustomerPage({ params }: EditCustomerPageProps) {
  const { id } = await params
  redirect(`/dashboard/customers/${id}?edit=1`)
}
