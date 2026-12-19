"use client";

import type { ComponentProps } from "react";

import { PromoCodesManager } from "@/app/(dashboard)/dashboard/settings/promo-codes/promo-codes-manager";

/** The page and its header live in the manager: the create button opens its dialog. */
export const PromoCodesSettingsContent = (props: ComponentProps<typeof PromoCodesManager>) => (
  <PromoCodesManager {...props} />
);
