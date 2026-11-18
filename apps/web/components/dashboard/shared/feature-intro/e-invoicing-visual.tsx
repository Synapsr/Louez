"use client";

import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import styles from "./e-invoicing-visual.module.css";
import { FeatureVisual, featureVisualClasses as v } from "./feature-visual";

const STEPS = [300, 1500, 2900] as const;
const LINE_WIDTHS = ["70%", "90%", "80%", "55%"] as const;

/**
 * Electronic invoicing: a supplier invoice draws itself, the approved
 * platform checks it, a seal pops and the status line reaches "received in
 * Louez". Universal: no company or amount that belongs to anyone.
 */
export const EInvoicingVisual = ({ className }: { className?: string }) => {
  const t = useTranslations("dashboard.featureIntro.visuals.eInvoicing");
  const format = useFormatter();

  return (
    <FeatureVisual steps={STEPS} artClassName={styles.art} className={className}>
      <span className={styles.grid} />

      <div className={cn(v.paper, styles.doc)}>
        <div className={styles.docHead}>
          <b>{t("invoice")}</b>
          <span className={styles.logo} />
        </div>
        {LINE_WIDTHS.map((width) => (
          <div key={width} className={cn(v.skel, styles.line)} style={{ width }} />
        ))}
        <div className={styles.total}>
          <span>{t("total")}</span>
          <span>{format.number(1248, { style: "currency", currency: "EUR" })}</span>
        </div>
        <div className={styles.scan} />
      </div>

      <div className={styles.seal}>
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m5 12 5 5 9-10" />
        </svg>
      </div>

      <div className={styles.status}>
        <div className={styles.labels}>
          <span>{t("sent")}</span>
          <span>{t("verified")}</span>
          <span>{t("received")}</span>
        </div>
        <div className={styles.bar}>
          <i />
          <i />
          <i />
        </div>
      </div>
    </FeatureVisual>
  );
};
