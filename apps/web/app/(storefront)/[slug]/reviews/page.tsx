import { permanentRedirect } from "next/navigation";

import { getStorefrontUrl } from "@/lib/storefront-url";

export const instant = false;

interface ReviewsPageProps {
  params: Promise<{ slug: string }>;
}

/**
 * Reviews are displayed on the storefront home page (`/#reviews`). Direct
 * visits or shared `/reviews` links redirect there instead of returning 404.
 */
const ReviewsPage = async ({ params }: ReviewsPageProps) => {
  const { slug } = await params;
  permanentRedirect(getStorefrontUrl(slug, "/#reviews"));
};

export default ReviewsPage;
