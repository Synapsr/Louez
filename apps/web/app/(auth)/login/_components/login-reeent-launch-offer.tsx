"use client";

import { useFormatter, useTranslations } from "next-intl";

interface LoginReeentLaunchOfferProps {
  /** Seats still open in reeent's launch cohort, read live by the page. */
  remaining: number;
  total: number;
}

/** reeent's launch offer, the reason to publish: no reeent commission for life, and the seats left. */
export const LoginReeentLaunchOffer = ({ remaining, total }: LoginReeentLaunchOfferProps) => {
  const t = useTranslations("auth.reeentJoin.offer");
  const format = useFormatter();

  return (
    <div className="bg-reeent-ink/42 flex items-center gap-4 rounded-[22px] border border-white/30 bg-linear-to-b from-white/8 to-white/8 px-5 py-4 shadow-[0_10px_36px_--theme(--color-reeent-ink/28%),inset_0_1px_0_--theme(--color-white/18%)] backdrop-blur-[22px] backdrop-saturate-[1.6]">
      <span className="text-lueur-400 flex-none text-2xl leading-[normal] font-[650] tracking-[-0.03em] lg:text-[34px]">
        {format.number(0, { style: "currency", currency: "EUR", maximumFractionDigits: 0 })}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-[15px] font-[650]">{t("title")}</span>
        <span className="text-[13px] text-white/80">{t("remaining", { remaining, total })}</span>
        <span
          role="progressbar"
          aria-label={t("progressLabel")}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={remaining}
          className="block h-[5px] overflow-hidden rounded-full bg-white/20"
        >
          <span
            className="bg-lueur-500 block h-full rounded-full"
            style={{ width: `${(remaining / total) * 100}%` }}
          />
        </span>
      </span>
    </div>
  );
};
