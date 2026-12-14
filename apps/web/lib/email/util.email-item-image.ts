import { toAbsoluteUrl } from "@louez/utils";

import { env } from "@/env";

/**
 * The photo an email shows beside a reserved product (the first of its
 * snapshot), as an absolute URL: a standalone deployment stores site-relative
 * paths, and a mail client resolves none.
 */
export const getEmailItemImageUrl = (image: string | null | undefined): string | null =>
  image ? toAbsoluteUrl(image, env.NEXT_PUBLIC_APP_URL) : null;
