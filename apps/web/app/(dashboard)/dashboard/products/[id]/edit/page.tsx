import { RedirectWithHash } from "./redirect-with-hash";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface EditProductPageProps {
  params: Promise<{ id: string }>;
}

/**
 * The product is edited in place on its page, in tabs. Old links keep
 * working: `/edit#section-pricing` lands on the Tarification tab.
 */
export default async function EditProductPage({ params }: EditProductPageProps) {
  const { id } = await params;
  return <RedirectWithHash to={`/dashboard/products/${id}`} />;
}
