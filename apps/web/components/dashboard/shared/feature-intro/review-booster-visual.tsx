"use client";

import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { FeatureVisual, featureVisualClasses as v } from "./feature-visual";
import styles from "./review-booster-visual.module.css";

const STEPS = [400, 1700, 2300, 3900] as const;
const STAR_PATH = "M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z";
const STARS = [0, 1, 2, 3, 4] as const;

/**
 * Review booster: a thank-you reaches the customer, they tap it, five stars
 * fill and the shop's Google rating gains one review. Universal: no shop,
 * product or customer name.
 */
export const ReviewBoosterVisual = ({ className }: { className?: string }) => {
  const t = useTranslations("dashboard.featureIntro.visuals.reviewBooster");
  const format = useFormatter();

  return (
    <FeatureVisual steps={STEPS} artClassName={styles.art} className={className}>
      <div className={styles.big}>
        <div className={styles.num}>
          {format.number(4.8, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
        </div>
        <div className={styles.row}>
          {STARS.map((index) => (
            <svg
              key={index}
              viewBox="0 0 24 24"
              style={index === 4 ? { opacity: 0.55 } : undefined}
            >
              <path d={STAR_PATH} />
            </svg>
          ))}
        </div>
        <div className={styles.count}>
          <span className={styles.tick}>
            <span>{format.number(126)}</span>
            <span>{format.number(127)}</span>
          </span>
          <span>{t("reviews")}</span>
        </div>
      </div>

      <span className={styles.plus}>+1</span>

      <div className={cn(v.paper, styles.notif)}>
        <span className={styles.notifIcon} />
        <div>
          <b>{t("store")}</b>
          <span className={v.muted}>{t("thanks")}</span>
        </div>
        <span className={styles.tap} />
      </div>

      <div className={cn(v.paper, styles.card)}>
        <div className={styles.head}>
          <span className={styles.avatar}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#7a3b00">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" />
            </svg>
          </span>
          <div>
            <b>{t("customer")}</b>
            <span className={v.muted}>{t("justNow")}</span>
          </div>
        </div>
        <div className={styles.stars}>
          {STARS.map((index) => (
            <svg key={index} viewBox="0 0 24 24">
              <path className={styles.starBg} d={STAR_PATH} />
              <path className={styles.starFg} d={STAR_PATH} />
            </svg>
          ))}
        </div>
        <div className={styles.lines}>
          <div className={v.skel} style={{ width: "92%" }} />
          <div className={v.skel} style={{ width: "64%" }} />
        </div>
      </div>
    </FeatureVisual>
  );
};
