"use client";

import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import styles from "./advisor-visual.module.css";
import { FeatureVisual, featureVisualClasses as v } from "./feature-visual";

const STEPS = [400, 1300, 2600, 3200] as const;

/**
 * Online advisor: on the storefront, a visitor asks whether it is free this
 * weekend, the advisor types, answers and shows it available. Universal: no
 * shop, product or customer name.
 */
export const AdvisorVisual = ({ className }: { className?: string }) => {
  const t = useTranslations("dashboard.featureIntro.visuals.advisor");

  return (
    <FeatureVisual steps={STEPS} artClassName={styles.art} className={className}>
      <div className={styles.site}>
        <div className={styles.siteNav}>
          <b>{t("store")}</b>
          <i />
        </div>
        <div className={styles.siteHero} />
        <div className={styles.tiles}>
          <i />
          <i />
          <i />
        </div>
      </div>

      <div className={cn(v.paper, styles.widget)}>
        <div className={styles.head}>
          <span className={styles.avatar} />
          <div>
            <b>{t("name")}</b>
            <span className={v.muted}>{t("online")}</span>
          </div>
        </div>
        <div className={styles.body}>
          <div className={cn(styles.bubble, styles.question)}>{t("question")}</div>
          <div className={cn(styles.bubble, styles.answer, styles.reply)}>
            {t("answer")}
            <div className={styles.product}>
              <i />
              <div>
                <b>{t("dates")}</b>
                <span>{t("available")}</span>
              </div>
            </div>
          </div>
          <div className={cn(styles.bubble, styles.answer, styles.typing)}>
            <i />
            <i />
            <i />
          </div>
        </div>
        <div className={styles.input}>{t("input")}</div>
      </div>
    </FeatureVisual>
  );
};
