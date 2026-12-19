import { redirect } from "next/navigation";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface EditProductPageProps {
  params: Promise<{ id: string }>;
}

/**
 * The product is edited in place on its page, in tabs. Old links keep
 * working, redirected by the server (no blank page first): a bare « Modifier »
 * link opens the Produit tab, and the browser carries a fragment over the
 * redirect, so `/edit#section-pricing` lands on the Tarification tab
 * (`ProductDetailTabs` reads it).
 */
export default async function EditProductPage({ params }: EditProductPageProps) {
  const { id } = await params;
  redirect(`/dashboard/products/${id}?tab=product`);
}
